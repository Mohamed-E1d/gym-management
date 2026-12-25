import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { isMembershipActive } from '../lib/business';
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

export async function activeMembershipFor(memberId: string) {
  const memberships = await prisma.membership.findMany({
    where: { memberId, status: 'ACTIVE' },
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
