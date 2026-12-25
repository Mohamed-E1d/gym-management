import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { audit } from '../lib/audit';
import { formatDate } from '../lib/dates';
import { sendEmail } from '../lib/email';
import { ApiError, conflict, forbidden, notFound } from '../lib/errors';
import {
  maybeActivateMembership,
  maybeActivatePtEnrollment,
  paidTotal,
} from './memberships';

// دفع أونلاين — SANDBOX حاليًا: مفيش بوابة حقيقية، الـcheckout بينشئ
// دفعة PENDING والـwebhook/المحاكاة بيكملوها. Paymob/Fawry الحقيقي
// يحتاج حساب تاجر ومفاتيحه، وساعتها provider يتغير وبس.

export function receiptNumber(): string {
  return `IRH-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

// إيصال بالإيميل بعد أي دفعة مكتملة (يدوية أو أونلاين)
export async function emailReceipt(paymentId: string) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      membership: { include: { member: true, plan: true } },
      ptEnrollment: { include: { member: true, package: true } },
    },
  });
  if (!payment || payment.status !== 'COMPLETED') return;
  const member = payment.membership?.member ?? payment.ptEnrollment?.member;
  if (!member) return;
  const what = paymentStatement(payment).label;
  await sendEmail({
    to: member.email,
    userId: member.id,
    subject: `IRON HOUSE receipt ${payment.receiptNumber}`,
    body:
      `Hi ${member.name},\n\n` +
      `We received your payment of ${payment.amount.toString()} EGP for ${what} ` +
      `on ${formatDate(payment.paidAt)}.\n` +
      `Receipt number: ${payment.receiptNumber}\n\nTrain strong,\nIRON HOUSE`,
    dedupeKey: `receipt:${payment.id}`,
  });
}

export async function createCheckout(
  memberId: string,
  target: { membershipId?: string; ptEnrollmentId?: string },
) {
  return prisma.$transaction(async (tx) => {
    // قفل الهدف: checkoutين متزامنين ما يعدّوش الرصيد ولا يكرروا pending.
    if (target.membershipId) {
      await tx.$queryRaw`SELECT id FROM memberships WHERE id = ${target.membershipId}::uuid FOR UPDATE`;
    } else if (target.ptEnrollmentId) {
      await tx.$queryRaw`SELECT id FROM pt_enrollments WHERE id = ${target.ptEnrollmentId}::uuid FOR UPDATE`;
    }
    let amount: Prisma.Decimal;
    let purpose: 'MEMBERSHIP_PLAN' | 'MEMBERSHIP_RENEWAL' | 'PT_PACKAGE' = 'MEMBERSHIP_PLAN';
    let description = '';
    if (target.membershipId) {
      const membership = await tx.membership.findUnique({
        where: { id: target.membershipId }, include: { plan: true },
      });
      if (!membership) throw notFound('Membership');
      if (membership.memberId !== memberId) throw forbidden();
      if (membership.status === 'CANCELLED') {
        throw conflict('MEMBERSHIP_CANCELLED', 'This membership was cancelled');
      }
      const paid = await paidTotal(tx, { membershipId: membership.id });
      const balance = membership.priceSnapshot.minus(paid);
      if (balance.lte(0)) throw conflict('NOTHING_TO_PAY', 'This membership is fully paid');
      // بالتقسيط الـcheckout بيحصّل قسط واحد، غير كده الرصيد كله
      amount =
        membership.installmentCount && membership.installmentCount > 1 && membership.installmentAmount
          ? Prisma.Decimal.min(membership.installmentAmount, balance)
          : balance;
      const renewalAudit = await tx.auditLog.findFirst({
        where: { action: 'MEMBERSHIP_RENEWED', entity: 'membership', entityId: membership.id },
      });
      purpose = renewalAudit ? 'MEMBERSHIP_RENEWAL' : 'MEMBERSHIP_PLAN';
      description = `${purpose === 'MEMBERSHIP_RENEWAL' ? 'Membership renewal' : 'Membership plan'}: ${membership.plan.name}`;
    } else {
      const enrollment = await tx.ptEnrollment.findUnique({
        where: { id: target.ptEnrollmentId! },
        include: { package: true, trainer: { include: { user: { select: { name: true } } } } },
      });
      if (!enrollment) throw notFound('PT enrollment');
      if (enrollment.memberId !== memberId) throw forbidden();
      if (enrollment.status === 'CANCELLED') {
        throw conflict('PT_CANCELLED', 'This PT enrollment was cancelled');
      }
      const paid = await paidTotal(tx, { ptEnrollmentId: enrollment.id });
      amount = enrollment.totalPrice.minus(paid);
      if (amount.lte(0)) throw conflict('NOTHING_TO_PAY', 'This PT package is fully paid');
      purpose = 'PT_PACKAGE';
      description = `PT package: ${enrollment.package.name} with ${enrollment.trainer.user.name}`;
    }

    // إعادة استخدام دفعة معلقة بنفس القيمة بدل تكديس دفعات مهجورة
    const existing = await tx.payment.findFirst({
      where: { ...target, status: 'PENDING', method: 'ONLINE', amount },
      orderBy: { createdAt: 'desc' },
    });
    const payment = existing
      ? await tx.payment.update({
          where: { id: existing.id },
          data: { purpose, description },
        })
      : await tx.payment.create({
        data: {
          membershipId: target.membershipId,
          ptEnrollmentId: target.ptEnrollmentId,
          amount,
          purpose,
          description,
          method: 'ONLINE',
          status: 'PENDING',
          provider: 'sandbox',
          providerRef: `sandbox_${crypto.randomUUID()}`,
          receiptNumber: receiptNumber(),
          createdById: memberId,
        },
      });
    await audit(memberId, 'CHECKOUT_CREATED', 'payment', payment.id, {
      amount: amount.toString(),
      provider: 'sandbox',
    }, tx);
    return payment;
  });
}

// منطق نتيجة الدفع الموحّد: الـwebhook الحقيقي والمحاكاة بيعدّوا من هنا.
// Idempotent: تكرار نفس النتيجة ما يعملش حاجة مرتين.
export async function processPaymentResult(input: {
  paymentId?: string;
  providerRef?: string;
  status: 'success' | 'failed';
  actorId?: string | null;
}) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = input.paymentId
      ? await tx.payment.findUnique({ where: { id: input.paymentId } })
      : await tx.payment.findUnique({ where: { providerRef: input.providerRef! } });
    if (!payment) throw notFound('Payment');

    if (payment.status === 'COMPLETED' || payment.status === 'PARTIALLY_REFUNDED' || payment.status === 'REFUNDED') {
      return { payment, alreadyProcessed: true };
    }
    if (input.status === 'failed') {
      if (payment.status === 'FAILED') return { payment, alreadyProcessed: true };
      const failed = await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED' },
      });
      await audit(input.actorId ?? null, 'PAYMENT_FAILED', 'payment', payment.id, {
        provider: payment.provider,
      }, tx);
      return { payment: failed, alreadyProcessed: false };
    }

    const completed = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'COMPLETED', paidAt: new Date() },
    });
    if (payment.membershipId) await maybeActivateMembership(tx, payment.membershipId);
    if (payment.ptEnrollmentId) await maybeActivatePtEnrollment(tx, payment.ptEnrollmentId);
    await audit(input.actorId ?? null, 'PAYMENT_COMPLETED', 'payment', payment.id, {
      amount: payment.amount.toString(),
      provider: payment.provider,
    }, tx);
    return { payment: completed, alreadyProcessed: false };
  });

  if (!result.alreadyProcessed && result.payment.status === 'COMPLETED') {
    await emailReceipt(result.payment.id);
  }
  return result;
}


export type PaymentPurposeValue = 'MEMBERSHIP_PLAN' | 'MEMBERSHIP_RENEWAL' | 'PT_PACKAGE';

export const paymentInclude = {
  refunds: true,
  membership: {
    include: {
      member: { select: { id: true, name: true, email: true, phone: true } },
      plan: true,
    },
  },
  ptEnrollment: {
    include: {
      member: { select: { id: true, name: true, email: true, phone: true } },
      package: true,
      trainer: { include: { user: { select: { id: true, name: true } } } },
    },
  },
} satisfies Prisma.PaymentInclude;

type PaymentWithStatementRelations = {
  purpose?: PaymentPurposeValue | null;
  description?: string | null;
  membership?: {
    id: string; startDate: Date; endDate: Date; status: string;
    member?: { id: string; name: string } | null;
    plan?: { id: string; name: string; durationDays?: number } | null;
  } | null;
  ptEnrollment?: {
    id: string; startsAt: Date; endsAt: Date; status: string; purchasedSessions?: number;
    member?: { id: string; name: string } | null;
    package?: { id: string; name: string; sessionCount?: number } | null;
    trainer?: { userId?: string; user?: { id?: string; name: string } | null } | null;
  } | null;
};

// بيان موحّد للإيصال وقائمة المدفوعات والتقارير. الصفوف القديمة اللي
// purpose/description فيها null بتتشتق من الهدف المرتبط.
export function paymentStatement(payment: PaymentWithStatementRelations) {
  if (payment.ptEnrollment) {
    const packageName = payment.ptEnrollment.package?.name ?? 'PT package';
    const trainerName = payment.ptEnrollment.trainer?.user?.name ?? null;
    const label = payment.description ?? `PT package: ${packageName}${trainerName ? ` with ${trainerName}` : ''}`;
    return {
      type: 'PT_PACKAGE' as const,
      purpose: 'PT_PACKAGE' as const,
      label,
      description: label,
      planId: null, planName: null,
      packageId: payment.ptEnrollment.package?.id ?? null,
      packageName,
      trainerId: payment.ptEnrollment.trainer?.user?.id ?? payment.ptEnrollment.trainer?.userId ?? null,
      trainerName,
      memberId: payment.ptEnrollment.member?.id ?? null,
      memberName: payment.ptEnrollment.member?.name ?? null,
      periodStart: payment.ptEnrollment.startsAt,
      periodEnd: payment.ptEnrollment.endsAt,
      sessions: payment.ptEnrollment.purchasedSessions ?? payment.ptEnrollment.package?.sessionCount ?? null,
    };
  }
  const planName = payment.membership?.plan?.name ?? 'Membership plan';
  const type = payment.purpose === 'MEMBERSHIP_RENEWAL' ? 'MEMBERSHIP_RENEWAL' : 'MEMBERSHIP_PLAN';
  const label = payment.description
    ?? `${type === 'MEMBERSHIP_RENEWAL' ? 'Membership renewal' : 'Membership plan'}: ${planName}`;
  return {
    type: type as PaymentPurposeValue,
    purpose: type as PaymentPurposeValue,
    label,
    description: label,
    planId: payment.membership?.plan?.id ?? null,
    planName,
    packageId: null, packageName: null,
    trainerId: null, trainerName: null,
    memberId: payment.membership?.member?.id ?? null,
    memberName: payment.membership?.member?.name ?? null,
    periodStart: payment.membership?.startDate ?? null,
    periodEnd: payment.membership?.endDate ?? null,
    sessions: null,
  };
}

export function withPaymentStatement<T extends PaymentWithStatementRelations>(payment: T) {
  const statement = paymentStatement(payment);
  return {
    ...payment,
    purpose: statement.purpose,
    description: statement.description,
    statement,
    memberName: statement.memberName,
  };
}

export async function buildReceipt(paymentId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const payment = await db.payment.findUnique({ where: { id: paymentId }, include: paymentInclude });
  if (!payment) throw notFound('Payment');
  const settings = await db.gymSettings.findUnique({ where: { id: 1 } });
  const enriched = withPaymentStatement(payment);
  const refunded = payment.refunds.reduce((sum, r) => sum.plus(r.amount), new Prisma.Decimal(0));
  return {
    gymName: settings?.gymName ?? 'IRON HOUSE',
    currency: settings?.currency ?? 'EGP',
    receiptNumber: payment.receiptNumber,
    issuedAt: payment.paidAt,
    paidAt: payment.paidAt,
    paidAtDisplay: formatDate(payment.paidAt),
    member: enriched.statement.memberId
      ? { id: enriched.statement.memberId, name: enriched.statement.memberName }
      : null,
    statement: enriched.statement,
    amount: payment.amount,
    refundedTotal: refunded,
    netAmount: payment.amount.minus(refunded),
    method: payment.method,
    status: payment.status,
    payment: enriched,
  };
}

export interface ManualPaymentInput {
  membershipId?: string;
  ptEnrollmentId?: string;
  amount: number | Prisma.Decimal;
  method: 'CASH' | 'CARD_POS' | 'INSTAPAY' | 'BANK_TRANSFER';
  purpose?: PaymentPurposeValue;
  description?: string;
  idempotencyKey?: string | null;
  createdById: string;
}

// تسجيل دفعة يدوية داخل transaction: تحقق من الهدف والرصيد والبيان،
// وتفعيل العضوية/الباقة عند اكتمال الشرط — كله أو لا شيء.
export async function recordManualPayment(tx: Prisma.TransactionClient, input: ManualPaymentInput) {
  const amount = new Prisma.Decimal(input.amount);
  if (amount.lte(0)) throw conflict('INVALID_PAYMENT_AMOUNT', 'Payment amount must be positive');
  if (Boolean(input.membershipId) === Boolean(input.ptEnrollmentId)) {
    throw conflict('PAYMENT_TARGET_INVALID', 'Payment must link to exactly one of membership or PT enrollment');
  }
  const targetId = input.membershipId ?? input.ptEnrollmentId!;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) {
    throw notFound(input.membershipId ? 'Membership' : 'PT enrollment');
  }
  // قفل صف الهدف قبل فحص الرصيد والـidempotency: دفعتين متزامنتين
  // (أو إعادة إرسال بنفس المفتاح) ما يعدّوش المستحق ولا يتكرروا.
  if (input.membershipId) {
    await tx.$queryRaw`SELECT id FROM memberships WHERE id = ${input.membershipId}::uuid FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM pt_enrollments WHERE id = ${input.ptEnrollmentId}::uuid FOR UPDATE`;
  }
  if (input.idempotencyKey) {
    const existing = await tx.payment.findUnique({
      where: { idempotencyKey: input.idempotencyKey }, include: paymentInclude,
    });
    if (existing) {
      const same = existing.membershipId === (input.membershipId ?? null)
        && existing.ptEnrollmentId === (input.ptEnrollmentId ?? null)
        && existing.amount.equals(amount)
        && existing.method === input.method;
      if (!same) {
        throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different payment');
      }
      return { payment: existing, idempotentReplay: true };
    }
  }

  let purpose: PaymentPurposeValue;
  let description: string;
  if (input.membershipId) {
    const membership = await tx.membership.findUnique({
      where: { id: input.membershipId }, include: { plan: true, member: true },
    });
    if (!membership) throw notFound('Membership');
    if (membership.status === 'CANCELLED') {
      throw conflict('MEMBERSHIP_CANCELLED', 'This membership was cancelled', {
        member: { id: membership.member.id, name: membership.member.name },
      });
    }
    const paid = await paidTotal(tx, { membershipId: membership.id });
    const outstanding = membership.priceSnapshot.minus(paid);
    if (outstanding.lte(0)) throw conflict('NOTHING_TO_PAY', 'This membership is fully paid');
    if (amount.gt(outstanding)) {
      throw conflict('PAYMENT_EXCEEDS_BALANCE', 'Payment exceeds the outstanding membership balance', {
        outstanding: outstanding.toString(),
      });
    }
    if (input.purpose === 'PT_PACKAGE') {
      throw conflict('PAYMENT_PURPOSE_MISMATCH', 'A membership payment cannot have a PT package purpose');
    }
    const renewalAudit = input.purpose ? null : await tx.auditLog.findFirst({
      where: { action: 'MEMBERSHIP_RENEWED', entity: 'membership', entityId: membership.id },
    });
    purpose = input.purpose ?? (renewalAudit ? 'MEMBERSHIP_RENEWAL' : 'MEMBERSHIP_PLAN');
    description = input.description?.trim()
      || `${purpose === 'MEMBERSHIP_RENEWAL' ? 'Membership renewal' : 'Membership plan'}: ${membership.plan.name}`;
  } else {
    const enrollment = await tx.ptEnrollment.findUnique({
      where: { id: input.ptEnrollmentId! },
      include: { package: true, member: true, trainer: { include: { user: true } } },
    });
    if (!enrollment) throw notFound('PT enrollment');
    if (enrollment.status === 'CANCELLED') {
      throw conflict('PT_PACKAGE_CANCELLED', 'This PT enrollment was cancelled', {
        member: { id: enrollment.member.id, name: enrollment.member.name },
      });
    }
    const paid = await paidTotal(tx, { ptEnrollmentId: enrollment.id });
    const outstanding = enrollment.totalPrice.minus(paid);
    if (outstanding.lte(0)) throw conflict('NOTHING_TO_PAY', 'This PT package is fully paid');
    if (amount.gt(outstanding)) {
      throw conflict('PAYMENT_EXCEEDS_BALANCE', 'Payment exceeds the outstanding PT package balance', {
        outstanding: outstanding.toString(),
      });
    }
    if (input.purpose && input.purpose !== 'PT_PACKAGE') {
      throw conflict('PAYMENT_PURPOSE_MISMATCH', 'A PT payment must have a PT package purpose');
    }
    purpose = 'PT_PACKAGE';
    description = input.description?.trim()
      || `PT package: ${enrollment.package.name} with ${enrollment.trainer.user.name}`;
  }

  try {
    const created = await tx.payment.create({
      data: {
        membershipId: input.membershipId,
        ptEnrollmentId: input.ptEnrollmentId,
        amount, purpose, description,
        method: input.method,
        receiptNumber: receiptNumber(),
        idempotencyKey: input.idempotencyKey ?? null,
        createdById: input.createdById,
      },
    });
    if (input.membershipId) await maybeActivateMembership(tx, input.membershipId);
    if (input.ptEnrollmentId) await maybeActivatePtEnrollment(tx, input.ptEnrollmentId);
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: created.id }, include: paymentInclude,
    });
    return { payment, idempotentReplay: false };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && input.idempotencyKey) {
      throw new ApiError(409, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used');
    }
    throw err;
  }
}
