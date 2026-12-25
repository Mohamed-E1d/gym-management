import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { isMembershipActive } from '../lib/business';
import { notify } from '../lib/notify';

type Tx = Prisma.TransactionClient;

// المدفوع فعليًا = مجموع الدفعات − مجموع المسترجعات
export async function paidTotal(
  tx: Tx,
  target: { membershipId?: string; ptEnrollmentId?: string },
): Promise<Prisma.Decimal> {
  const payments = await tx.payment.findMany({
    where: target,
    include: { refunds: true },
  });
  return payments.reduce((sum, p) => {
    const refunded = p.refunds.reduce((s, r) => s.plus(r.amount), new Prisma.Decimal(0));
    return sum.plus(p.amount).minus(refunded);
  }, new Prisma.Decimal(0));
}

// التفعيل بعد سداد 100% بس — الدفع الجزئي ما يفعّلش
export async function maybeActivateMembership(tx: Tx, membershipId: string) {
  const membership = await tx.membership.findUnique({ where: { id: membershipId } });
  if (!membership || membership.status !== 'PENDING_PAYMENT') return membership;
  const paid = await paidTotal(tx, { membershipId });
  if (paid.gte(membership.priceSnapshot)) {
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
