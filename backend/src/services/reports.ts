import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { ApiError, conflict } from '../lib/errors';
import { audit } from '../lib/audit';
import {
  cairoDateString,
  cairoDayRange,
  formatDate,
  isValidDateString,
} from '../lib/dates';
import { paymentInclude, paymentStatement, withPaymentStatement } from './payments';
import { PAID_STATUSES } from './memberships';

const ZERO = new Prisma.Decimal(0);
const METHODS = ['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER', 'ONLINE'] as const;

type PaymentRow = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;
// payment موجودة لما الاسترجاع حركة يوم/فترة والدفعة الأصلية بره الفترة:
// لازم يظهر في الـbreakdown حتى لو gross الفترة للبند ده صفر.
type RefundRow = { paymentId: string; amount: Prisma.Decimal; payment?: PaymentRow };

function money(value: Prisma.Decimal | number | string | null | undefined) {
  return new Prisma.Decimal(value ?? 0).toDecimalPlaces(2);
}

export function parseReportRange(query: { from?: unknown; to?: unknown }) {
  const parse = (value: unknown, edge: 'from' | 'to'): Date | null => {
    if (typeof value !== 'string' || !value) return null;
    if (isValidDateString(value)) {
      const range = cairoDayRange(value);
      return edge === 'from' ? range.start : new Date(range.end.getTime() - 1);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      throw new ApiError(422, 'VALIDATION_ERROR', `Query param ${edge} must be YYYY-MM-DD or an ISO datetime`);
    }
    return date;
  };
  const from = parse(query.from, 'from') ?? new Date(0);
  const to = parse(query.to, 'to') ?? new Date();
  if (to < from) throw new ApiError(422, 'VALIDATION_ERROR', 'Query param to must be after from');
  return { from, to };
}

interface Bucket {
  key: string;
  label: string;
  gross: Prisma.Decimal;
  refunds: Prisma.Decimal;
  payments: number;
  [extra: string]: unknown;
}

function bucketize(
  payments: PaymentRow[],
  refunds: RefundRow[],
  keyFor: (payment: PaymentRow) => { key: string; label: string; extra?: Record<string, unknown> } | null,
) {
  const refundByPayment = new Map<string, Prisma.Decimal>();
  for (const refund of refunds) {
    refundByPayment.set(
      refund.paymentId,
      (refundByPayment.get(refund.paymentId) ?? ZERO).plus(refund.amount),
    );
  }
  const buckets = new Map<string, Bucket>();
  for (const payment of payments) {
    const identity = keyFor(payment);
    if (!identity) continue;
    const bucket = buckets.get(identity.key) ?? {
      key: identity.key,
      label: identity.label,
      gross: ZERO,
      refunds: ZERO,
      payments: 0,
      ...(identity.extra ?? {}),
    };
    bucket.gross = bucket.gross.plus(payment.amount);
    bucket.refunds = bucket.refunds.plus(refundByPayment.get(payment.id) ?? ZERO);
    bucket.payments += 1;
    buckets.set(identity.key, bucket);
  }
  const periodPaymentIds = new Set(payments.map((payment) => payment.id));
  for (const refund of refunds) {
    if (!refund.payment || periodPaymentIds.has(refund.paymentId)) continue;
    const identity = keyFor(refund.payment);
    if (!identity) continue;
    const bucket = buckets.get(identity.key) ?? {
      key: identity.key,
      label: identity.label,
      gross: ZERO,
      refunds: ZERO,
      payments: 0,
      ...(identity.extra ?? {}),
    };
    bucket.refunds = bucket.refunds.plus(refund.amount);
    buckets.set(identity.key, bucket);
  }
  return [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      gross: money(bucket.gross),
      refunds: money(bucket.refunds),
      net: money(bucket.gross.minus(bucket.refunds)),
    }))
    .sort((a, b) => b.net.comparedTo(a.net));
}

function breakdowns(payments: PaymentRow[], refunds: RefundRow[]) {
  const byMethod = METHODS.map((method) => {
    const rows = payments.filter((p) => p.method === method);
    const ids = new Set(rows.map((p) => p.id));
    const gross = rows.reduce((sum, p) => sum.plus(p.amount), ZERO);
    const refunded = refunds
      .filter((r) => ids.has(r.paymentId) || r.payment?.method === method)
      .reduce((sum, r) => sum.plus(r.amount), ZERO);
    return {
      key: method,
      method,
      label: method,
      gross: money(gross),
      refunds: money(refunded),
      net: money(gross.minus(refunded)),
      payments: rows.length,
    };
  });
  const byPurpose = bucketize(payments, refunds, (payment) => {
    const statement = paymentStatement(payment);
    return { key: statement.purpose, label: statement.purpose, extra: { purpose: statement.purpose } };
  });
  const byPlan = bucketize(payments, refunds, (payment) => {
    const statement = paymentStatement(payment);
    return statement.planId
      ? {
          key: statement.planId,
          label: statement.planName ?? 'Membership plan',
          extra: { planId: statement.planId, planName: statement.planName },
        }
      : null;
  });
  const byPackage = bucketize(payments, refunds, (payment) => {
    const statement = paymentStatement(payment);
    return statement.packageId
      ? {
          key: statement.packageId,
          label: statement.packageName ?? 'PT package',
          extra: { packageId: statement.packageId, packageName: statement.packageName },
        }
      : null;
  });
  const byTrainer = bucketize(payments, refunds, (payment) => {
    const statement = paymentStatement(payment);
    return statement.trainerId
      ? {
          key: statement.trainerId,
          label: statement.trainerName ?? 'Trainer',
          extra: { trainerId: statement.trainerId, trainerName: statement.trainerName },
        }
      : null;
  });
  return { byMethod, byPurpose, byPlan, byPackage, byTrainer };
}

async function outstandingMemberships() {
  const open = await prisma.membership.findMany({
    where: { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'FROZEN'] } },
    select: { id: true, priceSnapshot: true },
  });
  if (!open.length) return ZERO;
  const ids = open.map((m) => m.id);
  const [payments, refunds] = await Promise.all([
    prisma.payment.groupBy({
      by: ['membershipId'],
      where: { membershipId: { in: ids }, status: { in: [...PAID_STATUSES] } },
      _sum: { amount: true },
    }),
    prisma.refund.findMany({
      where: { payment: { membershipId: { in: ids }, status: { in: [...PAID_STATUSES] } } },
      select: { amount: true, payment: { select: { membershipId: true } } },
    }),
  ]);
  const paidMap = new Map<string, Prisma.Decimal>();
  for (const row of payments) {
    if (row.membershipId) paidMap.set(row.membershipId, row._sum.amount ?? ZERO);
  }
  for (const refund of refunds) {
    const membershipId = refund.payment.membershipId;
    if (membershipId) {
      paidMap.set(membershipId, (paidMap.get(membershipId) ?? ZERO).minus(refund.amount));
    }
  }
  return open.reduce((sum, membership) => {
    const balance = membership.priceSnapshot.minus(paidMap.get(membership.id) ?? ZERO);
    return balance.gt(0) ? sum.plus(balance) : sum;
  }, ZERO);
}

export async function revenueReport(from: Date, to: Date) {
  const paidWhere: Prisma.PaymentWhereInput = {
    paidAt: { gte: from, lte: to },
    status: { in: [...PAID_STATUSES] },
  };
  const [payments, refunds, outstanding, commissions, payouts] = await Promise.all([
    prisma.payment.findMany({
      where: paidWhere,
      include: paymentInclude,
      orderBy: { paidAt: 'asc' },
    }),
    // تقرير الإيراد: الاسترجاع بيتحسب على دفعة الفترة نفسها.
    prisma.refund.findMany({
      where: { payment: paidWhere },
      select: { paymentId: true, amount: true },
    }),
    outstandingMemberships(),
    prisma.trainerCommission.groupBy({
      by: ['trainerId', 'status'],
      where: { createdAt: { gte: from, lte: to } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.trainerPayout.groupBy({
      by: ['trainerId'],
      where: { paidAt: { gte: from, lte: to } },
      _sum: { totalAmount: true },
      _count: true,
    }),
  ]);
  const gross = payments.reduce((sum, p) => sum.plus(p.amount), ZERO);
  const refunded = refunds.reduce((sum, r) => sum.plus(r.amount), ZERO);
  const detail = breakdowns(payments, refunds);
  const trainerNames = new Map(
    detail.byTrainer.map((row) => [row.key, row.label]),
  );
  const missingTrainerIds = [
    ...new Set([...commissions.map((c) => c.trainerId), ...payouts.map((p) => p.trainerId)]),
  ].filter((id) => !trainerNames.has(id));
  if (missingTrainerIds.length) {
    const trainers = await prisma.user.findMany({
      where: { id: { in: missingTrainerIds } },
      select: { id: true, name: true },
    });
    for (const trainer of trainers) trainerNames.set(trainer.id, trainer.name);
  }
  const trainerIds = new Set([
    ...detail.byTrainer.map((row) => row.key),
    ...commissions.map((c) => c.trainerId),
    ...payouts.map((p) => p.trainerId),
  ]);
  const byTrainer = [...trainerIds].map((trainerId) => {
    const sales = detail.byTrainer.find((row) => row.key === trainerId);
    const pending = commissions
      .filter((c) => c.trainerId === trainerId && c.status === 'PENDING')
      .reduce((sum, c) => sum.plus(c._sum.amount ?? ZERO), ZERO);
    const paidCommission = commissions
      .filter((c) => c.trainerId === trainerId && c.status === 'PAID')
      .reduce((sum, c) => sum.plus(c._sum.amount ?? ZERO), ZERO);
    const payout = payouts.find((p) => p.trainerId === trainerId);
    return {
      key: trainerId,
      trainerId,
      trainerName: trainerNames.get(trainerId) ?? 'Trainer',
      label: trainerNames.get(trainerId) ?? 'Trainer',
      gross: sales?.gross ?? ZERO,
      refunds: sales?.refunds ?? ZERO,
      net: sales?.net ?? ZERO,
      payments: sales?.payments ?? 0,
      commissionsPending: money(pending),
      commissionsPaid: money(paidCommission),
      commissionsTotal: money(pending.plus(paidCommission)),
      payouts: money(payout?._sum.totalAmount ?? ZERO),
      payoutCount: payout?._count ?? 0,
    };
  }).sort((a, b) => b.net.comparedTo(a.net));

  return {
    from,
    to,
    timezone: 'Africa/Cairo',
    gross: money(gross),
    refunds: money(refunded),
    net: money(gross.minus(refunded)),
    outstanding: money(outstanding),
    payments: payments.length,
    ...detail,
    byTrainer,
  };
}

export async function dashboardOverview(now = new Date()) {
  const today = cairoDateString(now);
  const { start, end } = cairoDayRange(today);
  const in7Days = new Date(now.getTime() + 7 * 86_400_000);
  const [
    members,
    active,
    expiringSoon,
    expired,
    todayCheckIns,
    todayCheckOuts,
    revenue,
    recentPayments,
    todayPayments,
    todayRefunds,
    currentlyInRows,
  ] = await Promise.all([
    prisma.user.count({ where: { role: 'MEMBER' } }),
    prisma.membership.count({ where: { status: 'ACTIVE', endDate: { gte: start } } }),
    prisma.membership.count({
      where: { status: 'ACTIVE', endDate: { gte: start, lte: in7Days } },
    }),
    prisma.membership.count({
      where: { OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', endDate: { lt: start } }] },
    }),
    prisma.attendance.count({ where: { checkInAt: { gte: start, lt: end } } }),
    prisma.attendance.count({ where: { checkOutAt: { gte: start, lt: end } } }),
    prisma.payment.aggregate({
      where: { status: { in: [...PAID_STATUSES] } },
      _sum: { amount: true },
    }),
    prisma.payment.findMany({
      where: { status: { in: [...PAID_STATUSES] } },
      include: paymentInclude,
      orderBy: { paidAt: 'desc' },
      take: 5,
    }),
    prisma.payment.findMany({
      where: {
        paidAt: { gte: start, lt: end },
        status: { in: [...PAID_STATUSES] },
      },
      include: paymentInclude,
      orderBy: { paidAt: 'asc' },
    }),
    prisma.refund.findMany({
      where: { createdAt: { gte: start, lt: end } },
      include: { payment: { include: paymentInclude } },
    }),
    prisma.attendance.findMany({
      where: { checkOutAt: null },
      include: { member: { select: { id: true, name: true, phone: true } } },
      orderBy: { checkInAt: 'asc' },
    }),
  ]);

  const detail = breakdowns(
    todayPayments,
    todayRefunds.map((r) => ({ paymentId: r.paymentId, amount: r.amount, payment: r.payment })),
  );
  const gross = todayPayments.reduce((sum, p) => sum.plus(p.amount), ZERO);
  const refunded = todayRefunds.reduce((sum, r) => sum.plus(r.amount), ZERO);
  const cashGross = todayPayments
    .filter((p) => p.method === 'CASH')
    .reduce((sum, p) => sum.plus(p.amount), ZERO);
  const cashRefunds = todayRefunds
    .filter((r) => r.payment.method === 'CASH')
    .reduce((sum, r) => sum.plus(r.amount), ZERO);
  const currentlyIn = currentlyInRows.map((row) => ({
    id: row.id,
    attendanceId: row.id,
    memberId: row.member.id,
    memberName: row.member.name,
    member: row.member,
    phone: row.member.phone,
    checkInAt: row.checkInAt,
    durationMinutes: Math.max(0, Math.floor((now.getTime() - row.checkInAt.getTime()) / 60_000)),
  }));

  return {
    date: today,
    dateDisplay: formatDate(start),
    timezone: 'Africa/Cairo',
    members,
    activeMemberships: active,
    expiringSoon,
    expiredMemberships: expired,
    todayAttendance: todayCheckIns,
    todayCheckIns,
    todayCheckOuts,
    currentlyInCount: currentlyIn.length,
    currentlyIn,
    totalRevenue: money(revenue._sum.amount ?? ZERO),
    todayRevenue: {
      gross: money(gross),
      refunds: money(refunded),
      net: money(gross.minus(refunded)),
      payments: todayPayments.length,
      byMethod: detail.byMethod,
      byPurpose: detail.byPurpose,
    },
    // كاش اليوم بمعناه الحرفي: طريقة CASH بس، بعد استرجاعات الكاش.
    todayCash: {
      gross: money(cashGross),
      refunds: money(cashRefunds),
      net: money(cashGross.minus(cashRefunds)),
      payments: todayPayments.filter((p) => p.method === 'CASH').length,
    },
    cashToday: money(cashGross.minus(cashRefunds)),
    recentPayments: recentPayments.map(withPaymentStatement),
  };
}

function jsonSafe(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function dayCloseSummary(date: string, openingCash = ZERO) {
  if (!isValidDateString(date)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Query param date must be a valid YYYY-MM-DD date');
  }
  const { start, end } = cairoDayRange(date);
  const [
    payments,
    refundRows,
    payoutRows,
    checkIns,
    checkOuts,
    newMembers,
    membershipsCreated,
    renewals,
    ptSessionsBooked,
    ptSessionsCompleted,
    classBookings,
    closed,
  ] = await Promise.all([
    prisma.payment.findMany({
      where: { paidAt: { gte: start, lt: end }, status: { in: [...PAID_STATUSES] } },
      include: paymentInclude,
      orderBy: { paidAt: 'asc' },
    }),
    // تقفيل اليوم حركة نقدية: الاسترجاع بيتحسب يوم خروجه، مش يوم الدفعة.
    prisma.refund.findMany({
      where: { createdAt: { gte: start, lt: end } },
      include: { payment: { include: paymentInclude } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.trainerPayout.findMany({
      where: { paidAt: { gte: start, lt: end } },
      include: { trainer: { include: { user: { select: { id: true, name: true } } } } },
      orderBy: { paidAt: 'asc' },
    }),
    prisma.attendance.count({ where: { checkInAt: { gte: start, lt: end } } }),
    prisma.attendance.count({ where: { checkOutAt: { gte: start, lt: end } } }),
    prisma.user.count({
      where: { role: 'MEMBER', createdAt: { gte: start, lt: end } },
    }),
    prisma.membership.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.auditLog.count({
      where: { action: 'MEMBERSHIP_RENEWED', createdAt: { gte: start, lt: end } },
    }),
    prisma.ptSession.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.ptSession.count({
      where: { status: 'COMPLETED', startAt: { gte: start, lt: end } },
    }),
    prisma.classBooking.count({ where: { createdAt: { gte: start, lt: end } } }),
    prisma.dayClose.findUnique({
      where: { businessDate: new Date(`${date}T00:00:00.000Z`) },
      include: { closedBy: { select: { id: true, name: true } } },
    }),
  ]);

  // الاسترجاع حركة اليوم حتى لو الدفعة الأصلية من يوم قبل كده:
  // breakdowns بيضيف بند الاسترجاع بـgross صفر بدل ما يوقّعه.
  const detail = breakdowns(
    payments,
    refundRows.map((r) => ({ paymentId: r.paymentId, amount: r.amount, payment: r.payment })),
  );
  const byMethod = METHODS.map((method) => {
    const base = detail.byMethod.find((row) => row.method === method)!;
    const payouts = payoutRows
      .filter((p) => p.method === method)
      .reduce((sum, p) => sum.plus(p.totalAmount), ZERO);
    return {
      ...base,
      payouts: money(payouts),
      netMovement: money(base.gross.minus(base.refunds).minus(payouts)),
    };
  });
  const byPurpose = detail.byPurpose;
  const byPlan = detail.byPlan;
  const byPackage = detail.byPackage;
  const byTrainerSales = detail.byTrainer;
  const trainerIds = new Set([
    ...byTrainerSales.map((r) => r.key),
    ...payoutRows.map((p) => p.trainerId),
  ]);
  const byTrainer = [...trainerIds].map((trainerId) => {
    const sales = byTrainerSales.find((r) => r.key === trainerId);
    const trainerPayouts = payoutRows.filter((p) => p.trainerId === trainerId);
    return {
      key: trainerId,
      trainerId,
      trainerName: sales?.label ?? trainerPayouts[0]?.trainer.user.name ?? 'Trainer',
      label: sales?.label ?? trainerPayouts[0]?.trainer.user.name ?? 'Trainer',
      gross: sales?.gross ?? ZERO,
      refunds: sales?.refunds ?? ZERO,
      net: sales?.net ?? ZERO,
      payments: sales?.payments ?? 0,
      payouts: money(trainerPayouts.reduce((sum, p) => sum.plus(p.totalAmount), ZERO)),
      payoutCount: trainerPayouts.length,
    };
  });

  const gross = payments.reduce((sum, p) => sum.plus(p.amount), ZERO);
  const refunds = refundRows.reduce((sum, r) => sum.plus(r.amount), ZERO);
  const payouts = payoutRows.reduce((sum, p) => sum.plus(p.totalAmount), ZERO);
  const cash = byMethod.find((row) => row.method === 'CASH')!;
  const cashIn = cash.gross;
  const cashOut = cash.refunds.plus(cash.payouts);
  const expectedCash = openingCash.plus(cashIn).minus(cashOut);

  return {
    date,
    dateDisplay: formatDate(start),
    timezone: 'Africa/Cairo',
    openingCash: money(openingCash),
    gross: money(gross),
    refunds: money(refunds),
    netRevenue: money(gross.minus(refunds)),
    net: money(gross.minus(refunds)),
    payouts: money(payouts),
    netMovement: money(gross.minus(refunds).minus(payouts)),
    cashIn: money(cashIn),
    cashOut: money(cashOut),
    expectedCash: money(expectedCash),
    payments: payments.length,
    refundCount: refundRows.length,
    payoutCount: payoutRows.length,
    byMethod,
    byPurpose,
    byPlan,
    byPackage,
    byTrainer,
    operations: {
      checkIns,
      checkOuts,
      newMembers,
      membershipsCreated,
      renewals,
      ptSessionsBooked,
      ptSessionsCompleted,
      classBookings,
    },
    paymentRows: payments.map(withPaymentStatement),
    closed: closed
      ? {
          ...closed,
          businessDate: date,
          closedByName: closed.closedBy?.name ?? null,
        }
      : null,
    isClosed: Boolean(closed),
  };
}

export async function closeDay(input: {
  date: string;
  openingCash?: number;
  countedCash?: number;
  note?: string;
  closedById: string;
}) {
  if (input.date > cairoDateString()) {
    throw conflict('DAY_IN_FUTURE', 'A future business day cannot be closed', { date: input.date });
  }
  const openingCash = money(input.openingCash ?? 0);
  const summary = await dayCloseSummary(input.date, openingCash);
  if (summary.isClosed) {
    throw conflict('DAY_ALREADY_CLOSED', 'This business day was already closed', {
      date: input.date,
      closed: summary.closed,
    });
  }
  const countedCash = input.countedCash === undefined ? null : money(input.countedCash);
  try {
    const closed = await prisma.$transaction(async (tx) => {
      const row = await tx.dayClose.create({
      data: {
        businessDate: new Date(`${input.date}T00:00:00.000Z`),
        openingCash,
        gross: summary.gross,
        refunds: summary.refunds,
        netRevenue: summary.netRevenue,
        payouts: summary.payouts,
        cashIn: summary.cashIn,
        cashOut: summary.cashOut,
        expectedCash: summary.expectedCash,
        countedCash,
        cashDifference: countedCash ? countedCash.minus(summary.expectedCash) : null,
        summary: jsonSafe({ ...summary, paymentRows: undefined, closed: undefined }),
        note: input.note,
        closedById: input.closedById,
      },
        include: { closedBy: { select: { id: true, name: true } } },
      });
      await audit(input.closedById, 'DAY_CLOSED', 'day_close', row.id, {
        date: input.date,
        gross: summary.gross.toString(),
        netRevenue: summary.netRevenue.toString(),
        expectedCash: summary.expectedCash.toString(),
        countedCash: countedCash?.toString() ?? null,
        cashDifference: row.cashDifference?.toString() ?? null,
      }, tx);
      return row;
    });
    return {
      ...summary,
      isClosed: true,
      countedCash,
      cashDifference: closed.cashDifference,
      closed: {
        ...closed,
        businessDate: input.date,
        closedByName: closed.closedBy?.name ?? null,
      },
    };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      throw conflict('DAY_ALREADY_CLOSED', 'This business day was already closed', { date: input.date });
    }
    throw err;
  }
}
