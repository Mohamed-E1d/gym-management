import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import {
  effectiveMembershipStatus,
  isMembershipActive,
  membershipWindow,
  renewalWindow,
} from '../lib/business';
import { ApiError, conflict, notFound } from '../lib/errors';
import { cairoToday } from '../lib/dates';
import { notify } from '../lib/notify';

type Tx = Prisma.TransactionClient;

// المدفوع فعليًا = مجموع الدفعات المكتملة − مجموع المسترجعات.
// الدفعات PENDING/FAILED (أونلاين لسه ما اكتملش) ما تتحسبش أبدًا.
export const PAID_STATUSES = ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;

// نفس الحساب من دفعات محمّلة أصلًا (من غير استعلامات إضافية لكل صف)
export function paidTotalFromPayments(
  payments: { amount: Prisma.Decimal; status: string; refunds: { amount: Prisma.Decimal }[] }[],
): Prisma.Decimal {
  return payments
    .filter((p) => (PAID_STATUSES as readonly string[]).includes(p.status))
    .reduce((sum, p) => {
      const refunded = p.refunds.reduce((s, r) => s.plus(r.amount), new Prisma.Decimal(0));
      return sum.plus(p.amount).minus(refunded);
    }, new Prisma.Decimal(0));
}

export async function paidTotal(
  tx: Tx,
  target: { membershipId?: string; ptEnrollmentId?: string },
): Promise<Prisma.Decimal> {
  // تجميعان في الداتابيز بدل تحميل كل الدفعات والمسترجعات في الذاكرة
  const where = { ...target, status: { in: [...PAID_STATUSES] } };
  const payments = await tx.payment.aggregate({ where, _sum: { amount: true } });
  const refunds = await tx.refund.aggregate({
    where: { payment: where },
    _sum: { amount: true },
  });
  return (payments._sum.amount ?? new Prisma.Decimal(0)).minus(
    refunds._sum.amount ?? new Prisma.Decimal(0),
  );
}

// قاعدة التفعيل: السداد الكامل، أو — في التقسيط — سداد القسط الأول
// على الأقل (والباقي يفضل مستحقات ظاهرة في بيانات العضوية).
export function membershipActivationThreshold(m: {
  priceSnapshot: Prisma.Decimal;
  installmentCount: number | null;
  installmentAmount: Prisma.Decimal | null;
}): Prisma.Decimal {
  if (m.installmentCount && m.installmentCount > 1 && m.installmentAmount) {
    return m.installmentAmount;
  }
  return m.priceSnapshot;
}

export async function maybeActivateMembership(tx: Tx, membershipId: string) {
  const membership = await tx.membership.findUnique({ where: { id: membershipId } });
  if (!membership || membership.status !== 'PENDING_PAYMENT') return membership;
  const paid = await paidTotal(tx, { membershipId });
  if (paid.gte(membershipActivationThreshold(membership))) {
    const activated = await tx.membership.update({
      where: { id: membershipId },
      data: { status: 'ACTIVE' },
    });
    await notify(
      membership.memberId,
      'MEMBERSHIP_ACTIVATED',
      'Membership activated',
      'Your gym membership is now active. Train strong!',
      'membership',
      membership.id,
      tx,
    );
    return activated;
  }
  return membership;
}

export async function maybeActivatePtEnrollment(tx: Tx, enrollmentId: string) {
  const enrollment = await tx.ptEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment || enrollment.status !== 'PENDING_PAYMENT') return enrollment;
  const paid = await paidTotal(tx, { ptEnrollmentId: enrollmentId });
  if (paid.gte(enrollment.totalPrice)) {
    const activated = await tx.ptEnrollment.update({
      where: { id: enrollmentId },
      data: { status: 'ACTIVE' },
    });
    // رصيد الحصص بيتنشأ مرة واحدة عند التفعيل (سجل append-only)
    const existing = await tx.ptSessionCreditTransaction.findFirst({
      where: { enrollmentId, reason: 'PURCHASE' },
    });
    if (!existing) {
      await tx.ptSessionCreditTransaction.create({
        data: { enrollmentId, delta: enrollment.purchasedSessions, reason: 'PURCHASE' },
      });
    }
    await notify(
      enrollment.memberId,
      'PT_PURCHASED',
      'Personal training package activated',
      `Your ${enrollment.purchasedSessions}-session package is ready to book.`,
      'pt_enrollment',
      enrollment.id,
      tx,
    );
    return activated;
  }
  return enrollment;
}

// كل رد API فيه عضوية يطلع بـeffectiveStatus جنب status المخزنة،
// عشان العرض ما يعتمدش على حالة مخزنة ممكن تتعارض مع التواريخ.
export function withEffectiveStatus<T extends { status: string; startDate: Date; endDate: Date }>(
  membership: T,
): T & { effectiveStatus: ReturnType<typeof effectiveMembershipStatus> } {
  return { ...membership, effectiveStatus: effectiveMembershipStatus(membership) };
}

export async function activeMembershipFor(memberId: string) {
  // EXPIRED مخزنة بتواريخ سارية لازم تتاخد في الاعتبار — التواريخ تكسب.
  const memberships = await prisma.membership.findMany({
    where: { memberId, status: { in: ['ACTIVE', 'EXPIRED'] } },
    orderBy: { endDate: 'desc' },
  });
  return memberships.find((m) => isMembershipActive(m)) ?? null;
}

// المستحقات المتبقية على عضوية (بتظهر حتى بعد التفعيل بالتقسيط)
export async function membershipBalance(tx: Tx, membershipId: string) {
  const membership = await tx.membership.findUnique({ where: { id: membershipId } });
  if (!membership) return null;
  const paid = await paidTotal(tx, { membershipId });
  const outstanding = membership.priceSnapshot.minus(paid);
  return {
    paidTotal: paid,
    outstanding: outstanding.gt(0) ? outstanding : new Prisma.Decimal(0),
    balance: outstanding,
  };
}


export type MembershipRejectionCode =
  | 'MEMBER_SUSPENDED'
  | 'NO_MEMBERSHIP'
  | 'MEMBERSHIP_EXPIRED'
  | 'MEMBERSHIP_NOT_PAID'
  | 'MEMBERSHIP_FROZEN'
  | 'MEMBERSHIP_SUSPENDED'
  | 'MEMBERSHIP_CANCELLED'
  | 'MEMBERSHIP_NOT_STARTED';

export interface MembershipEligibility {
  eligible: boolean;
  membership: Awaited<ReturnType<typeof activeMembershipFor>>;
  code?: MembershipRejectionCode;
  message?: string;
  member?: { id: string; name: string; status: string };
  latestMembership?: {
    id: string; status: string; effectiveStatus: string;
    startDate: Date; endDate: Date; planName?: string;
  } | null;
}

// تصنيف واحد لكل أسباب الرفض، عشان الحضور وحجز PT والكلاسات ما يقولوش
// MEMBERSHIP_EXPIRED على كل حاجة: موقوف غير منتهي غير ما عندوش عضوية أصلًا.
export async function membershipEligibility(
  memberId: string,
  db: Tx | typeof prisma = prisma,
): Promise<MembershipEligibility> {
  const member = await db.user.findUnique({
    where: { id: memberId },
    select: { id: true, name: true, status: true, role: true },
  });
  if (!member || member.role !== 'MEMBER') throw notFound('Member');
  const publicMember = { id: member.id, name: member.name, status: member.status };
  if (member.status !== 'ACTIVE') {
    return {
      eligible: false, membership: null, member: publicMember,
      code: 'MEMBER_SUSPENDED', message: 'This member account is suspended',
    };
  }
  const memberships = await db.membership.findMany({
    where: { memberId },
    include: { plan: { select: { name: true } } },
    orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
  });
  const active = memberships.find((m) => isMembershipActive(m)) ?? null;
  if (active) return { eligible: true, membership: active, member: publicMember };
  const latest = memberships[0]
    ? {
        id: memberships[0].id, status: memberships[0].status,
        effectiveStatus: effectiveMembershipStatus(memberships[0]),
        startDate: memberships[0].startDate, endDate: memberships[0].endDate,
        planName: memberships[0].plan.name,
      }
    : null;
  if (memberships.length === 0) {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: null,
      code: 'NO_MEMBERSHIP', message: 'This member has no gym membership',
    };
  }
  const today = cairoToday();
  const current = memberships.filter(
    (m) => m.startDate.getTime() <= today.getTime() && today.getTime() <= m.endDate.getTime() + 86_399_999,
  );
  const pick = (status: string) => current.find((m) => m.status === status)
    ?? memberships.find((m) => m.status === status);
  const cases: [string, MembershipRejectionCode, string][] = [
    ['FROZEN', 'MEMBERSHIP_FROZEN', 'This membership is frozen'],
    ['SUSPENDED', 'MEMBERSHIP_SUSPENDED', 'This membership is suspended'],
    ['PENDING_PAYMENT', 'MEMBERSHIP_NOT_PAID', 'This membership is waiting for payment'],
  ];
  for (const [status, code, message] of cases) {
    const row = pick(status);
    // عضوية قديمة موقوفة/مجمدة ما تخفيش إن الأحدث منتهية؛ بنفضّل الحالي.
    if (row && current.includes(row)) {
      return { eligible: false, membership: null, member: publicMember, latestMembership: latest, code, message };
    }
  }
  const future = memberships.find(
    (m) => (m.status === 'ACTIVE' || m.status === 'EXPIRED' || m.status === 'PENDING_PAYMENT')
      && m.startDate.getTime() > today.getTime(),
  );
  if (future && future.status !== 'PENDING_PAYMENT') {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: latest,
      code: 'MEMBERSHIP_NOT_STARTED', message: 'This membership has not started yet',
    };
  }
  if (future?.status === 'PENDING_PAYMENT') {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: latest,
      code: 'MEMBERSHIP_NOT_PAID', message: 'This membership is waiting for payment',
    };
  }
  // منتهية فعليًا بالتاريخ بس — EXPIRED مخزنة بتواريخ سارية كانت
  // هتتقبل فوق في فحص isMembershipActive ومش هتوصل هنا.
  if (memberships.some((m) => effectiveMembershipStatus(m) === 'EXPIRED')) {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: latest,
      code: 'MEMBERSHIP_EXPIRED', message: 'This membership has expired',
    };
  }
  if (memberships.every((m) => m.status === 'CANCELLED')) {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: latest,
      code: 'MEMBERSHIP_CANCELLED', message: 'This membership was cancelled',
    };
  }
  const fallback = cases.find(([status]) => pick(status));
  if (fallback) {
    return {
      eligible: false, membership: null, member: publicMember, latestMembership: latest,
      code: fallback[1], message: fallback[2],
    };
  }
  return {
    eligible: false, membership: null, member: publicMember, latestMembership: latest,
    code: 'NO_MEMBERSHIP', message: 'This member has no active gym membership',
  };
}

export async function assertMembershipEligible(memberId: string, db: Tx | typeof prisma = prisma) {
  const result = await membershipEligibility(memberId, db);
  if (!result.eligible || !result.membership) {
    throw new ApiError(
      result.code === 'MEMBER_SUSPENDED' || result.code === 'MEMBERSHIP_SUSPENDED' ? 403 : 409,
      result.code ?? 'NO_MEMBERSHIP',
      result.message ?? 'An active paid gym membership is required',
      { member: result.member, latestMembership: result.latestMembership ?? null },
    );
  }
  return result.membership;
}

// إنشاء عضوية داخل transaction موجودة (استقبال/تجديد+دفع في عملية واحدة).
export async function createMembershipRecord(
  tx: Tx,
  memberId: string,
  planId: string,
  createdById: string | null,
  options: { installmentCount?: number; familySize?: number } = {},
) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(memberId)) {
    throw notFound('Member');
  }
  // قفل صف العضو: تجديدين متزامنين ما يبنوش نفس النافذة فوق بعض.
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${memberId}::uuid FOR UPDATE`;
  const member = await tx.user.findFirst({ where: { id: memberId, role: 'MEMBER' } });
  if (!member) throw notFound('Member');
  if (member.status !== 'ACTIVE') {
    throw new ApiError(403, 'MEMBER_SUSPENDED', 'This member account is suspended', {
      member: { id: member.id, name: member.name, status: member.status },
    });
  }
  const plan = await tx.membershipPlan.findUnique({ where: { id: planId } });
  if (!plan || !plan.isActive) throw notFound('Membership plan');
  const familySize = options.familySize ?? (plan.isFamily ? 1 : null);
  if (plan.isFamily) {
    if (plan.maxFamilyMembers && (familySize ?? 1) > plan.maxFamilyMembers) {
      throw conflict('FAMILY_SIZE_EXCEEDED', `This family plan covers up to ${plan.maxFamilyMembers} members`);
    }
  } else if (options.familySize && options.familySize > 1) {
    throw conflict('NOT_FAMILY_PLAN', 'This plan is not a family plan');
  }
  const installmentCount = options.installmentCount && options.installmentCount > 1
    ? options.installmentCount
    : null;
  const installmentAmount = installmentCount
    ? plan.price.div(installmentCount).toDecimalPlaces(2, Prisma.Decimal.ROUND_UP)
    : null;
  const current = await tx.membership.findFirst({
    where: { memberId, status: 'ACTIVE' },
    orderBy: { endDate: 'desc' },
  });
  // عضوية ACTIVE مستقبلية (تجديد مدفوع لسه ما بدأش) برضه بنبني بعدها،
  // وإلا الجديدة تبدأ النهارده وتتداخل مع الحالية. المنتهية بالتاريخ
  // بس (status لسه ACTIVE) تبدأ من النهارده.
  const window = current && current.endDate.getTime() >= cairoToday().getTime()
    ? renewalWindow(current.endDate, plan.durationDays)
    : membershipWindow(cairoToday(), plan.durationDays);
  return tx.membership.create({
    data: {
      memberId, planId, ...window, status: 'PENDING_PAYMENT',
      priceSnapshot: plan.price, familySize, installmentCount,
      installmentAmount, createdById,
    },
    include: { plan: true },
  });
}
