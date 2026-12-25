import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { conflict, forbidden, notFound } from '../lib/errors';
import {
  commissionAmount,
  isWithinAvailability,
  memberCancelOutcome,
} from '../lib/business';
import { audit } from '../lib/audit';
import { notify } from '../lib/notify';
import { activeMembershipFor } from './memberships';
import { formatDate } from '../lib/dates';

type Tx = Prisma.TransactionClient;

// الرصيد المتبقي = مجموع حركات سجل الحصص
export async function remainingCredit(tx: Tx, enrollmentId: string): Promise<number> {
  const agg = await tx.ptSessionCreditTransaction.aggregate({
    where: { enrollmentId },
    _sum: { delta: true },
  });
  return agg._sum.delta ?? 0;
}

// سعة المدرب: عدد الأعضاء النشطين عنده دلوقتي
export async function trainerActiveClients(tx: Tx, trainerId: string): Promise<number> {
  const rows = await tx.ptEnrollment.findMany({
    where: { trainerId, status: 'ACTIVE', endsAt: { gt: new Date() } },
    select: { memberId: true },
    distinct: ['memberId'],
  });
  return rows.length;
}

export async function assertTrainerCanAccept(tx: Tx, trainerId: string, memberId: string) {
  const trainer = await tx.trainerProfile.findUnique({ where: { userId: trainerId } });
  if (!trainer) throw notFound('Trainer');
  if (!trainer.acceptingClients) {
    throw conflict('TRAINER_NOT_ACCEPTING', 'This trainer is not accepting new clients');
  }
  const alreadyClient = await tx.ptEnrollment.findFirst({
    where: { trainerId, memberId, status: 'ACTIVE', endsAt: { gt: new Date() } },
  });
  if (!alreadyClient && (await trainerActiveClients(tx, trainerId)) >= trainer.maxActiveClients) {
    throw conflict('TRAINER_FULL', 'This trainer has reached the maximum number of clients');
  }
  return trainer;
}

// حجز حصة: كل الشروط بتتفحص جوه transaction واحدة، وقيد الاستبعاد
// في الداتابيز هو خط الدفاع الأخير ضد الحجز المزدوج المتزامن.
export async function bookSession(memberId: string, enrollmentId: string, startAt: Date) {
  return prisma.$transaction(async (tx) => {
    const enrollment = await tx.ptEnrollment.findUnique({
      where: { id: enrollmentId },
      include: { package: true, trainer: true },
    });
    if (!enrollment) throw notFound('PT enrollment');
    if (enrollment.memberId !== memberId) throw forbidden();

    const membership = await activeMembershipFor(memberId);
    if (!membership) {
      throw conflict('MEMBERSHIP_EXPIRED', 'An active paid gym membership is required to book');
    }
    if (enrollment.status !== 'ACTIVE' || enrollment.endsAt < startAt) {
      throw conflict('PT_PACKAGE_EXPIRED', 'This PT package is not valid for that date');
    }
    const credit = await remainingCredit(tx, enrollmentId);
    const upcomingBooked = await tx.ptSession.count({
      where: { enrollmentId, status: 'BOOKED', startAt: { gt: new Date() } },
    });
    if (credit - upcomingBooked <= 0) {
      throw conflict('PT_NO_CREDIT', 'No sessions remaining in this package');
    }

    const endAt = new Date(startAt.getTime() + enrollment.package.durationMinutes * 60_000);
    const windows = await tx.trainerAvailability.findMany({
      where: { trainerId: enrollment.trainerId },
    });
    if (windows.length > 0 && !isWithinAvailability(windows, startAt, endAt)) {
      throw conflict('OUTSIDE_AVAILABILITY', 'That time is outside the trainer availability');
    }
    const overlap = await tx.ptSession.findFirst({
      where: {
        trainerId: enrollment.trainerId,
        status: 'BOOKED',
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
    });
    if (overlap) throw conflict('SESSION_CONFLICT', 'The trainer already has a session then');

    try {
      const session = await tx.ptSession.create({
        data: {
          enrollmentId,
          memberId,
          trainerId: enrollment.trainerId,
          startAt,
          endAt,
          status: 'BOOKED',
        },
      });
      await notify(
        enrollment.trainerId,
        'SESSION_BOOKED',
        'New PT session booked',
        `A session was booked for ${formatDate(startAt)}.` ,
        'pt_session',
        session.id,
        tx,
      );
      return session;
    } catch (err) {
      // قيد الاستبعاد في PostgreSQL مسك تعارض متزامن
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        throw conflict('SESSION_CONFLICT', 'The trainer already has a session then');
      }
      throw err;
    }
  });
}

// إكمال الحصة: خصم رصيد + عمولة مدرب، الكل أو لا شيء (transaction)
export async function completeSession(sessionId: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.ptSession.findUnique({
      where: { id: sessionId },
      include: { enrollment: true },
    });
    if (!session) throw notFound('Session');
    if (session.status !== 'BOOKED') {
      throw conflict('SESSION_NOT_BOOKED', 'Only a booked session can be completed');
    }
    const amount = commissionAmount(
      session.enrollment.sessionPriceSnapshot,
      session.enrollment.commissionRateSnapshot,
    );
    const updated = await tx.ptSession.update({
      where: { id: sessionId },
      data: { status: 'COMPLETED', commissionAmount: amount },
    });
    await tx.ptSessionCreditTransaction.create({
      data: {
        enrollmentId: session.enrollmentId,
        delta: -1,
        reason: 'COMPLETION',
        sessionId,
        createdById: actorId,
      },
    });
    // sessionId unique في العمولات: مستحيل عمولتين لنفس الحصة
    await tx.trainerCommission.create({
      data: {
        trainerId: session.trainerId,
        sessionId,
        amount,
        rateSnapshot: session.enrollment.commissionRateSnapshot,
      },
    });
    await notify(
      session.memberId,
      'SESSION_COMPLETED',
      'Session completed',
      'One session was deducted from your package.',
      'pt_session',
      sessionId,
      tx,
    );
    return updated;
  });
}

export async function deductSession(
  sessionId: string,
  actorId: string,
  status: 'LATE_CANCELLED' | 'NO_SHOW',
  reason?: string,
) {
  return prisma.$transaction(async (tx) => {
    const session = await tx.ptSession.findUnique({ where: { id: sessionId } });
    if (!session) throw notFound('Session');
    if (session.status !== 'BOOKED') {
      throw conflict('SESSION_NOT_BOOKED', 'Only a booked session can change this way');
    }
    const updated = await tx.ptSession.update({
      where: { id: sessionId },
      data: { status, cancelReason: reason, cancelledById: actorId },
    });
    await tx.ptSessionCreditTransaction.create({
      data: {
        enrollmentId: session.enrollmentId,
        delta: -1,
        reason: status === 'NO_SHOW' ? 'NO_SHOW' : 'LATE_CANCEL',
        sessionId,
        createdById: actorId,
      },
    });
    return updated;
  });
}

// إلغاء من غير خصم (بدري من العضو، أو من المدرب/الأدمن)
export async function cancelSessionFree(sessionId: string, actorId: string, reason?: string) {
  const session = await prisma.ptSession.findUnique({ where: { id: sessionId } });
  if (!session) throw notFound('Session');
  if (session.status !== 'BOOKED') {
    throw conflict('SESSION_NOT_BOOKED', 'Only a booked session can be cancelled');
  }
  const updated = await prisma.ptSession.update({
    where: { id: sessionId },
    data: { status: 'CANCELLED', cancelReason: reason, cancelledById: actorId },
  });
  await audit(actorId, 'PT_SESSION_CANCELLED', 'pt_session', sessionId);
  return updated;
}

export async function memberCancelSession(sessionId: string, memberId: string, reason?: string) {
  const session = await prisma.ptSession.findUnique({ where: { id: sessionId } });
  if (!session) throw notFound('Session');
  if (session.memberId !== memberId) throw forbidden();
  const settings = await prisma.gymSettings.findUnique({ where: { id: 1 } });
  const outcome = memberCancelOutcome(
    session.startAt,
    new Date(),
    settings?.cancellationWindowHours ?? 12,
  );
  if (outcome === 'REFUNDED') return cancelSessionFree(sessionId, memberId, reason);
  return deductSession(sessionId, memberId, 'LATE_CANCELLED', reason);
}
