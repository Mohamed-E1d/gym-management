import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { ApiError, conflict, forbidden, notFound } from '../lib/errors';
import {
  commissionAmount,
  isWithinAvailability,
  memberCancelOutcome,
} from '../lib/business';
import { audit } from '../lib/audit';
import { notify } from '../lib/notify';
import { assertMembershipEligible } from './memberships';
import { cairoLocalToUtc, formatDate, isValidDateString } from '../lib/dates';

type Tx = Prisma.TransactionClient;

// الرصيد المتبقي = مجموع حركات سجل الحصص
export async function remainingCredit(tx: Tx, enrollmentId: string): Promise<number> {
  const agg = await tx.ptSessionCreditTransaction.aggregate({
    where: { enrollmentId },
    _sum: { delta: true },
  });
  return agg._sum.delta ?? 0;
}

// ملخص حصص الباقة للعرض والحجز معًا:
// - remainingSessions: رصيد الـledger (الحجز ما بيخصمش؛ الخصم عند
//   الإتمام أو الإلغاء المتأخر/عدم الحضور بس).
// - upcomingBooked: حصص BOOKED قادمة محجوزة من الرصيد ده.
// - availableSessions / availableToBook (نفس القيمة): اللي يقدر
//   يحجزه فعلًا = remainingSessions − upcomingBooked (ما ينزلش تحت 0).
// العرض لازم يستخدم available، وإلا باقة 4 وفيها حجز قائم تظهر 4/4.
export interface PtCreditSummary {
  remainingSessions: number;
  upcomingBooked: number;
  availableSessions: number;
  availableToBook: number;
}

export function ptCreditSummary(
  remainingSessions: number,
  upcomingBooked: number,
): PtCreditSummary {
  const available = Math.max(0, remainingSessions - upcomingBooked);
  return {
    remainingSessions,
    upcomingBooked,
    availableSessions: available,
    availableToBook: available,
  };
}

// ملخصات مجموعة باقات في تجميعين (رصيد + حجوزات قادمة) بدل N+1.
export async function ptCreditSummaries(
  enrollmentIds: string[],
  db: Tx | typeof prisma = prisma,
): Promise<Map<string, PtCreditSummary>> {
  const summaries = new Map<string, PtCreditSummary>();
  if (enrollmentIds.length === 0) return summaries;
  const [credits, booked] = await Promise.all([
    db.ptSessionCreditTransaction.groupBy({
      by: ['enrollmentId'],
      where: { enrollmentId: { in: enrollmentIds } },
      _sum: { delta: true },
    }),
    db.ptSession.groupBy({
      by: ['enrollmentId'],
      where: {
        enrollmentId: { in: enrollmentIds },
        status: 'BOOKED',
        startAt: { gt: new Date() },
      },
      _count: { _all: true },
    }),
  ]);
  const creditMap = new Map(credits.map((c) => [c.enrollmentId, c._sum.delta ?? 0]));
  const bookedMap = new Map(booked.map((b) => [b.enrollmentId, b._count._all]));
  for (const id of enrollmentIds) {
    summaries.set(id, ptCreditSummary(creditMap.get(id) ?? 0, bookedMap.get(id) ?? 0));
  }
  return summaries;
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

// مواعيد مدرب في يوم: نوافذ التوفر مقسمة بدايات كل 30 دقيقة، وكل
// slot معروف متاح ولا محجوز وسبب عدم الإتاحة — الفرونت ما يخمّنش.
export async function listTrainerSlots(input: {
  trainerId: string;
  date: string;
  durationMinutes?: number;
  memberId?: string;
  availableOnly?: boolean;
}) {
  if (!isValidDateString(input.date)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'Query param date must be a valid YYYY-MM-DD date');
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.trainerId)) {
    throw notFound('Trainer');
  }
  const trainer = await prisma.trainerProfile.findUnique({
    where: { userId: input.trainerId },
    include: { user: { select: { id: true, name: true, status: true } } },
  });
  if (!trainer) throw notFound('Trainer');
  const durationMinutes = input.durationMinutes ?? 60;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 240) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'durationMinutes must be between 15 and 240');
  }
  const [y, m, d] = input.date.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const windows = await prisma.trainerAvailability.findMany({
    where: { trainerId: input.trainerId, weekday },
    orderBy: { startTime: 'asc' },
  });
  const dayStart = cairoLocalToUtc(input.date, '00:00');
  const dayEnd = new Date(dayStart.getTime() + 86_400_000);
  const [trainerBooked, memberBooked] = await Promise.all([
    prisma.ptSession.findMany({
      where: {
        trainerId: input.trainerId, status: 'BOOKED',
        startAt: { lt: dayEnd }, endAt: { gt: dayStart },
      },
      select: { startAt: true, endAt: true, memberId: true },
    }),
    input.memberId
      ? prisma.ptSession.findMany({
          where: {
            memberId: input.memberId, status: 'BOOKED',
            startAt: { lt: dayEnd }, endAt: { gt: dayStart },
          },
          select: { startAt: true, endAt: true },
        })
      : Promise.resolve([]),
  ]);
  const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const toTime = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const now = new Date();
  const seen = new Set<string>();
  const slots = [];
  for (const w of windows) {
    for (
      let start = toMinutes(w.startTime);
      start + durationMinutes <= toMinutes(w.endTime);
      start += 30
    ) {
      const startTime = toTime(start);
      if (seen.has(startTime)) continue;
      seen.add(startTime);
      const startAt = cairoLocalToUtc(input.date, startTime);
      const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
      const ownBooking = trainerBooked.some(
        (b) => b.memberId === input.memberId && b.startAt < endAt && b.endAt > startAt,
      );
      const trainerTaken = trainerBooked.some((b) => b.startAt < endAt && b.endAt > startAt);
      const memberTaken = memberBooked.some((b) => b.startAt < endAt && b.endAt > startAt);
      let unavailableReason: string | null = null;
      if (trainer.user.status !== 'ACTIVE') unavailableReason = 'TRAINER_SUSPENDED';
      else if (startAt <= now) unavailableReason = 'SESSION_IN_PAST';
      else if (ownBooking) unavailableReason = 'ALREADY_BOOKED';
      else if (trainerTaken) unavailableReason = 'SESSION_CONFLICT';
      else if (memberTaken) unavailableReason = 'ALREADY_BOOKED';
      const available = unavailableReason === null;
      slots.push({
        startAt,
        endAt,
        startTime,
        endTime: toTime(start + durationMinutes),
        durationMinutes,
        available,
        booked: trainerTaken,
        status: available ? 'AVAILABLE' : ownBooking ? 'ALREADY_BOOKED' : trainerTaken ? 'BOOKED' : 'UNAVAILABLE',
        unavailableReason,
      });
    }
  }
  slots.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
  return {
    date: input.date,
    dateDisplay: formatDate(dayStart),
    timezone: 'Africa/Cairo',
    trainer: { id: trainer.user.id, name: trainer.user.name, status: trainer.user.status },
    durationMinutes,
    slots: input.availableOnly ? slots.filter((slot) => slot.available) : slots,
  };
}

async function validateBookableSession(
  tx: Tx,
  input: {
    memberId: string;
    enrollmentId: string;
    startAt: Date;
    excludeSessionId?: string;
    creditAlreadyDeducted?: boolean;
  },
) {
  const enrollment = await tx.ptEnrollment.findUnique({
    where: { id: input.enrollmentId },
    include: {
      package: true,
      member: { select: { id: true, name: true, status: true } },
      trainer: { include: { user: { select: { id: true, name: true, status: true } } } },
    },
  });
  if (!enrollment) throw notFound('PT enrollment');
  if (enrollment.memberId !== input.memberId) throw forbidden();
  if (input.startAt <= new Date()) {
    throw conflict('SESSION_IN_PAST', 'A PT session cannot be booked in the past', {
      member: { id: enrollment.member.id, name: enrollment.member.name },
    });
  }
  await assertMembershipEligible(input.memberId, tx);
  if (enrollment.trainer.user.status !== 'ACTIVE') {
    throw new ApiError(403, 'TRAINER_SUSPENDED', 'This trainer account is suspended', {
      trainer: { id: enrollment.trainer.user.id, name: enrollment.trainer.user.name },
    });
  }
  const endAt = new Date(input.startAt.getTime() + enrollment.package.durationMinutes * 60_000);
  if (enrollment.status === 'PENDING_PAYMENT') {
    throw conflict('PT_PACKAGE_NOT_PAID', 'This PT package is waiting for payment');
  }
  if (enrollment.status === 'CANCELLED') {
    throw conflict('PT_PACKAGE_CANCELLED', 'This PT package was cancelled');
  }
  if (enrollment.status !== 'ACTIVE' || enrollment.endsAt < endAt) {
    throw conflict('PT_PACKAGE_EXPIRED', 'This PT package is not valid for that date');
  }
  const credit = await remainingCredit(tx, input.enrollmentId);
  const upcomingBooked = await tx.ptSession.count({
    where: {
      enrollmentId: input.enrollmentId,
      status: 'BOOKED',
      startAt: { gt: new Date() },
      ...(input.excludeSessionId ? { id: { not: input.excludeSessionId } } : {}),
    },
  });
  // في إعادة الجدولة المتأخرة الرصيد هيتخصم من الحصة القديمة، فالحجز
  // الجديد محتاج رصيد إضافي فوق المحجوز — بنحسبه قبل ما نلمس القديمة.
  const availableToBook = credit - upcomingBooked - (input.creditAlreadyDeducted ? 1 : 0);
  if (availableToBook <= 0) {
    throw conflict('PT_NO_CREDIT', 'No sessions remaining in this package', {
      ...ptCreditSummary(credit, upcomingBooked),
    });
  }
  const windows = await tx.trainerAvailability.findMany({
    where: { trainerId: enrollment.trainerId },
  });
  if (!isWithinAvailability(windows, input.startAt, endAt)) {
    throw conflict('OUTSIDE_AVAILABILITY', 'That time is outside the trainer availability', {
      trainer: { id: enrollment.trainer.user.id, name: enrollment.trainer.user.name },
    });
  }
  const ownOverlap = await tx.ptSession.findFirst({
    where: {
      memberId: input.memberId,
      status: 'BOOKED',
      startAt: { lt: endAt },
      endAt: { gt: input.startAt },
      ...(input.excludeSessionId ? { id: { not: input.excludeSessionId } } : {}),
    },
    include: { trainer: { include: { user: { select: { name: true } } } } },
  });
  if (ownOverlap) {
    throw conflict('ALREADY_BOOKED', 'You already have a PT session at that time', {
      member: { id: enrollment.member.id, name: enrollment.member.name },
      existingSessionId: ownOverlap.id,
      startAt: ownOverlap.startAt,
      endAt: ownOverlap.endAt,
      trainerName: ownOverlap.trainer.user.name,
    });
  }
  const trainerOverlap = await tx.ptSession.findFirst({
    where: {
      trainerId: enrollment.trainerId,
      status: 'BOOKED',
      startAt: { lt: endAt },
      endAt: { gt: input.startAt },
      ...(input.excludeSessionId ? { id: { not: input.excludeSessionId } } : {}),
    },
  });
  if (trainerOverlap) {
    throw conflict('SESSION_CONFLICT', 'The trainer already has a session then', {
      trainer: { id: enrollment.trainer.user.id, name: enrollment.trainer.user.name },
    });
  }
  return { enrollment, endAt, credit, upcomingBooked, availableToBook };
}

function enrichedSession<T extends object>(
  session: T,
  enrollment: Awaited<ReturnType<typeof validateBookableSession>>['enrollment'],
  credit: number,
  upcomingBookedAfter: number,
) {
  return {
    ...session,
    member: { id: enrollment.member.id, name: enrollment.member.name },
    memberName: enrollment.member.name,
    trainer: { id: enrollment.trainer.user.id, name: enrollment.trainer.user.name },
    trainerName: enrollment.trainer.user.name,
    package: { id: enrollment.package.id, name: enrollment.package.name },
    packageName: enrollment.package.name,
    ...ptCreditSummary(credit, upcomingBookedAfter),
  };
}

// حجز حصة: كل الشروط بتتفحص جوه transaction واحدة، وقيد الاستبعاد
// في الداتابيز هو خط الدفاع الأخير ضد الحجز المزدوج المتزامن.
export async function bookSession(memberId: string, enrollmentId: string, startAt: Date) {
  return prisma.$transaction(async (tx) => {
    const checked = await validateBookableSession(tx, { memberId, enrollmentId, startAt });
    try {
      const session = await tx.ptSession.create({
        data: {
          enrollmentId,
          memberId,
          trainerId: checked.enrollment.trainerId,
          startAt,
          endAt: checked.endAt,
          status: 'BOOKED',
        },
      });
      await notify(
        checked.enrollment.trainerId,
        'SESSION_BOOKED',
        'New PT session booked',
        `${checked.enrollment.member.name} booked a session for ${formatDate(startAt)}.`,
        'pt_session',
        session.id,
        tx,
      );
      return enrichedSession(session, checked.enrollment, checked.credit, checked.upcomingBooked + 1);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        throw conflict('SESSION_CONFLICT', 'The trainer already has a session then');
      }
      throw err;
    }
  });
}

// إعادة جدولة ذرّية: الجديد يتحقق منه الأول؛ لو فشل، القديمة تفضل
// محجوزة زي ما هي (قبل كده كانت بتتلغي وبعدين الحجز يفشل).
export async function rescheduleSession(sessionId: string, memberId: string, startAt: Date) {
  return prisma.$transaction(async (tx) => {
    const old = await tx.ptSession.findUnique({ where: { id: sessionId } });
    if (!old) throw notFound('Session');
    if (old.memberId !== memberId) throw forbidden();
    if (old.status !== 'BOOKED') {
      throw conflict(
        old.status === 'CANCELLED' || old.status === 'LATE_CANCELLED'
          ? 'SESSION_ALREADY_CANCELLED'
          : 'SESSION_NOT_BOOKED',
        'Only a booked session can be rescheduled',
      );
    }
    const settings = await tx.gymSettings.findUnique({ where: { id: 1 } });
    const outcome = memberCancelOutcome(
      old.startAt,
      new Date(),
      settings?.cancellationWindowHours ?? 12,
    );
    const checked = await validateBookableSession(tx, {
      memberId,
      enrollmentId: old.enrollmentId,
      startAt,
      excludeSessionId: old.id,
      creditAlreadyDeducted: outcome === 'DEDUCTED',
    });
    const cancelled = await tx.ptSession.update({
      where: { id: old.id },
      data: {
        status: outcome === 'DEDUCTED' ? 'LATE_CANCELLED' : 'CANCELLED',
        cancelReason: 'Rescheduled',
        cancelledById: memberId,
      },
    });
    if (outcome === 'DEDUCTED') {
      await tx.ptSessionCreditTransaction.create({
        data: {
          enrollmentId: old.enrollmentId,
          delta: -1,
          reason: 'LATE_CANCEL',
          sessionId: old.id,
          createdById: memberId,
        },
      });
    }
    const session = await tx.ptSession.create({
      data: {
        enrollmentId: old.enrollmentId,
        memberId,
        trainerId: checked.enrollment.trainerId,
        startAt,
        endAt: checked.endAt,
        status: 'BOOKED',
      },
    });
    await audit(memberId, 'PT_SESSION_RESCHEDULED', 'pt_session', session.id, {
      fromSessionId: cancelled.id,
      creditDeducted: outcome === 'DEDUCTED',
    }, tx);
    const creditAfter = checked.credit - (outcome === 'DEDUCTED' ? 1 : 0);
    return {
      ...enrichedSession(session, checked.enrollment, creditAfter, checked.upcomingBooked + 1),
      rescheduledFromSessionId: cancelled.id,
      creditDeducted: outcome === 'DEDUCTED',
    };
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
      throw conflict(
        session.status === 'CANCELLED' || session.status === 'LATE_CANCELLED'
          ? 'SESSION_ALREADY_CANCELLED' : 'SESSION_NOT_BOOKED',
        'Only a booked session can be completed',
      );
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
      throw conflict(
        session.status === 'CANCELLED' || session.status === 'LATE_CANCELLED'
          ? 'SESSION_ALREADY_CANCELLED' : 'SESSION_NOT_BOOKED',
        'Only a booked session can change this way',
      );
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
    throw conflict(
      session.status === 'CANCELLED' || session.status === 'LATE_CANCELLED'
        ? 'SESSION_ALREADY_CANCELLED' : 'SESSION_NOT_BOOKED',
      'Only a booked session can be cancelled',
    );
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
