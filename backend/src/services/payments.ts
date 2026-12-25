import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { audit } from '../lib/audit';
import { formatDate } from '../lib/dates';
import { sendEmail } from '../lib/email';
import { conflict, forbidden, notFound } from '../lib/errors';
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
  const what = payment.membership
    ? `membership (${payment.membership.plan.name})`
    : `personal training (${payment.ptEnrollment!.package.name})`;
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
    let amount: Prisma.Decimal;
    if (target.membershipId) {
      const membership = await tx.membership.findUnique({ where: { id: target.membershipId } });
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
    } else {
      const enrollment = await tx.ptEnrollment.findUnique({
        where: { id: target.ptEnrollmentId! },
      });
      if (!enrollment) throw notFound('PT enrollment');
      if (enrollment.memberId !== memberId) throw forbidden();
      if (enrollment.status === 'CANCELLED') {
        throw conflict('PT_CANCELLED', 'This PT enrollment was cancelled');
      }
      const paid = await paidTotal(tx, { ptEnrollmentId: enrollment.id });
      amount = enrollment.totalPrice.minus(paid);
      if (amount.lte(0)) throw conflict('NOTHING_TO_PAY', 'This PT package is fully paid');
    }

    // إعادة استخدام دفعة معلقة بنفس القيمة بدل تكديس دفعات مهجورة
    const existing = await tx.payment.findFirst({
      where: { ...target, status: 'PENDING', method: 'ONLINE', amount },
      orderBy: { createdAt: 'desc' },
    });
    const payment =
      existing ??
      (await tx.payment.create({
        data: {
          membershipId: target.membershipId,
          ptEnrollmentId: target.ptEnrollmentId,
          amount,
          method: 'ONLINE',
          status: 'PENDING',
          provider: 'sandbox',
          providerRef: `sandbox_${crypto.randomUUID()}`,
          receiptNumber: receiptNumber(),
          createdById: memberId,
        },
      }));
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
