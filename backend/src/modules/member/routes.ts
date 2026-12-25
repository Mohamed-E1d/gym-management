import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { ApiError, forbidden, notFound } from '../../lib/errors';
import { config } from '../../config';
import { cairoLocalToUtc, formatDate } from '../../lib/dates';
import { audit } from '../../lib/audit';
import { authenticate, authorize, publicUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { Prisma } from '@prisma/client';
import { activeMembershipFor, paidTotalFromPayments } from '../../services/memberships';
import { createCheckout, processPaymentResult } from '../../services/payments';
import { bookClass, cancelClassBooking, listClasses } from '../../services/classes';
import { bookSession, memberCancelSession, remainingCredit } from '../../services/pt';
import { createMembershipFor, createPtEnrollmentFor } from '../admin/routes';

export const memberRouter = Router();
memberRouter.use(authenticate, authorize('MEMBER'));

// هوية العضو من الجلسة دايمًا، عمرها ما تيجي من الفرونت
memberRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const memberId = req.user!.id;
    const [membership, enrollment, nextSession] = await Promise.all([
      activeMembershipFor(memberId),
      prisma.ptEnrollment.findFirst({
        where: { memberId, status: 'ACTIVE', endsAt: { gt: new Date() } },
        include: { trainer: { include: { user: { select: { name: true } } } }, package: true },
        orderBy: { endsAt: 'desc' },
      }),
      prisma.ptSession.findFirst({
        where: { memberId, status: 'BOOKED', startAt: { gt: new Date() } },
        include: { trainer: { include: { user: { select: { name: true } } } } },
        orderBy: { startAt: 'asc' },
      }),
    ]);
    const remainingSessions = enrollment
      ? await prisma.$transaction((tx) => remainingCredit(tx, enrollment.id))
      : null;
    return res.json({ data: { membership, ptEnrollment: enrollment, remainingSessions, nextSession } });
  }),
);

memberRouter.get(
  '/profile',
  asyncHandler(async (req, res) => res.json({ data: publicUser(req.user!) })),
);

memberRouter.patch(
  '/profile',
  validate(z.object({
    name: z.string().min(2).optional(),
    phone: z.string().optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.update({ where: { id: req.user!.id }, data: req.body });
    return res.json({ data: publicUser(user) });
  }),
);

memberRouter.get(
  '/membership',
  asyncHandler(async (req, res) => {
    const memberships = await prisma.membership.findMany({
      where: { memberId: req.user!.id },
      include: { plan: true, payments: { include: { refunds: true } } },
      orderBy: { endDate: 'desc' },
    });
    // المستحقات ظاهرة دايمًا — خصوصًا مع التقسيط بعد التفعيل.
    // بتتحسب من الدفعات المحمّلة أصلًا بدل transaction لكل عضوية (N+1).
    const data = memberships.map((m) => {
      const paidTotal = paidTotalFromPayments(m.payments);
      const balance = m.priceSnapshot.minus(paidTotal);
      return {
        ...m,
        paidTotal,
        outstanding: balance.gt(0) ? balance : new Prisma.Decimal(0),
        startDateDisplay: formatDate(m.startDate),
        endDateDisplay: formatDate(m.endDate),
      };
    });
    return res.json({ data });
  }),
);

memberRouter.post(
  '/membership/request',
  validate(z.object({
    planId: z.string().uuid(),
    installmentCount: z.number().int().min(1).max(12).optional(),
    familySize: z.number().int().min(1).max(20).optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    // اختيار الباقة بينشئ طلب PENDING_PAYMENT — الدفع أونلاين أو عند الأدمن
    const membership = await createMembershipFor(req.user!.id, req.body.planId, req.user!.id, {
      installmentCount: req.body.installmentCount,
      familySize: req.body.familySize,
    });
    await audit(req.user!.id, 'MEMBERSHIP_REQUESTED', 'membership', membership.id);
    return res.status(201).json({ data: membership });
  }),
);

memberRouter.get(
  '/pt',
  asyncHandler(async (req, res) => {
    const enrollments = await prisma.ptEnrollment.findMany({
      where: { memberId: req.user!.id },
      include: {
        trainer: { include: { user: { select: { name: true } } } },
        package: true,
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    // الرصيد المتبقي لكل الباقات في groupBy واحد بدل transaction لكل باقة
    const credits = enrollments.length
      ? await prisma.ptSessionCreditTransaction.groupBy({
          by: ['enrollmentId'],
          where: { enrollmentId: { in: enrollments.map((e) => e.id) } },
          _sum: { delta: true },
        })
      : [];
    const creditMap = new Map(credits.map((c) => [c.enrollmentId, c._sum.delta ?? 0]));
    const data = enrollments.map((e) => ({
      ...e,
      remainingSessions: creditMap.get(e.id) ?? 0,
    }));
    return res.json({ data });
  }),
);

memberRouter.get(
  '/pt/trainers',
  asyncHandler(async (_req, res) => {
    const [trainers, packages] = await Promise.all([
      prisma.trainerProfile.findMany({
        where: { user: { status: 'ACTIVE' } },
        select: {
          userId: true, specialization: true, experienceYears: true,
          certifications: true, bio: true, sessionPrice: true, acceptingClients: true,
          user: { select: { name: true } }, availability: true,
        },
      }),
      prisma.ptPackage.findMany({ where: { isActive: true }, orderBy: { sessionCount: 'asc' } }),
    ]);
    return res.json({ data: { trainers, packages } });
  }),
);

memberRouter.get(
  '/pt/trainers/:id',
  asyncHandler(async (req, res) => {
    const trainer = await prisma.trainerProfile.findUnique({
      where: { userId: req.params.id },
      select: {
        userId: true, specialization: true, experienceYears: true,
        certifications: true, bio: true, sessionPrice: true, acceptingClients: true,
        user: { select: { name: true } }, availability: true,
      },
    });
    if (!trainer) throw notFound('Trainer');
    return res.json({ data: trainer });
  }),
);

memberRouter.post(
  '/pt/request',
  validate(z.object({ trainerId: z.string().uuid(), packageId: z.string().uuid() }).strict()),
  asyncHandler(async (req, res) => {
    const enrollment = await createPtEnrollmentFor(
      req.user!.id, req.body.trainerId, req.body.packageId, req.user!.id,
    );
    await audit(req.user!.id, 'PT_ENROLLMENT_REQUESTED', 'pt_enrollment', enrollment.id);
    return res.status(201).json({ data: enrollment });
  }),
);

memberRouter.get(
  '/pt/sessions',
  asyncHandler(async (req, res) => {
    const data = await prisma.ptSession.findMany({
      where: { memberId: req.user!.id },
      include: { trainer: { include: { user: { select: { name: true } } } } },
      orderBy: { startAt: 'asc' },
    });
    return res.json({ data });
  }),
);

memberRouter.post(
  '/pt/sessions',
  validate(z.object({
    enrollmentId: z.string().uuid(),
    startAt: z.string().datetime(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const session = await bookSession(req.user!.id, req.body.enrollmentId, new Date(req.body.startAt));
    return res.status(201).json({ data: session });
  }),
);

memberRouter.post(
  '/pt/sessions/:id/cancel',
  validate(z.object({ reason: z.string().optional() }).strict()),
  asyncHandler(async (req, res) => {
    const session = await memberCancelSession(req.params.id, req.user!.id, req.body.reason);
    return res.json({ data: session });
  }),
);

memberRouter.post(
  '/pt/sessions/:id/reschedule',
  validate(z.object({ startAt: z.string().datetime() }).strict()),
  asyncHandler(async (req, res) => {
    const old = await prisma.ptSession.findUnique({ where: { id: req.params.id } });
    if (!old) throw notFound('Session');
    if (old.memberId !== req.user!.id) throw forbidden();
    // إلغاء + حجز جديد بنفس قواعد سياسة الـ12 ساعة
    await memberCancelSession(old.id, req.user!.id, 'Rescheduled');
    const session = await bookSession(req.user!.id, old.enrollmentId, new Date(req.body.startAt));
    return res.status(201).json({ data: session });
  }),
);

memberRouter.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const data = await prisma.attendance.findMany({
      where: { memberId: req.user!.id },
      orderBy: { checkInAt: 'desc' },
    });
    return res.json({ data });
  }),
);

memberRouter.get(
  '/payments',
  asyncHandler(async (req, res) => {
    const data = await prisma.payment.findMany({
      where: {
        OR: [
          { membership: { memberId: req.user!.id } },
          { ptEnrollment: { memberId: req.user!.id } },
        ],
      },
      include: { refunds: true },
      orderBy: { paidAt: 'desc' },
    });
    return res.json({ data });
  }),
);

// ---------- QR ----------
memberRouter.get(
  '/qr',
  asyncHandler(async (req, res) => res.json({ qrToken: req.user!.qrToken })),
);

// ---------- Online checkout (sandbox) ----------
const checkoutSchema = z
  .object({
    membershipId: z.string().uuid().optional(),
    ptEnrollmentId: z.string().uuid().optional(),
  })
  .strict()
  .refine((d) => Boolean(d.membershipId) !== Boolean(d.ptEnrollmentId), {
    message: 'Send exactly one of membershipId or ptEnrollmentId',
  });

memberRouter.post(
  '/checkout',
  validate(checkoutSchema),
  asyncHandler(async (req, res) => {
    const payment = await createCheckout(req.user!.id, req.body);
    return res.status(201).json({
      paymentId: payment.id,
      checkoutUrl: `/checkout/sandbox?paymentId=${payment.id}`,
      amount: payment.amount,
      provider: payment.provider,
      status: payment.status,
    });
  }),
);

// محاكاة نتيجة الدفع للديـمو — بتعدي بنفس منطق الـwebhook داخليًا.
// في الإنتاج مقفولة إلا لو SANDBOX_PAYMENTS_ENABLED=true صراحةً.
memberRouter.post(
  '/checkout/simulate',
  validate(z.object({
    paymentId: z.string().uuid(),
    result: z.enum(['success', 'failed']),
  }).strict()),
  asyncHandler(async (req, res) => {
    if (!config.sandboxPaymentsEnabled) {
      throw new ApiError(403, 'SANDBOX_DISABLED', 'Sandbox payments are disabled');
    }
    const payment = await prisma.payment.findUnique({
      where: { id: req.body.paymentId },
      include: { membership: true, ptEnrollment: true },
    });
    if (!payment) throw notFound('Payment');
    const ownerId = payment.membership?.memberId ?? payment.ptEnrollment?.memberId;
    if (ownerId !== req.user!.id) throw forbidden();
    const result = await processPaymentResult({
      paymentId: payment.id,
      status: req.body.result,
      actorId: req.user!.id,
    });
    return res.json({
      ok: true,
      paymentId: result.payment.id,
      status: result.payment.status,
      alreadyProcessed: result.alreadyProcessed,
    });
  }),
);

// ---------- Group classes ----------
memberRouter.get(
  '/classes',
  asyncHandler(async (req, res) => res.json({ data: await listClasses(req.user!.id) })),
);

memberRouter.post(
  '/classes/:id/book',
  asyncHandler(async (req, res) => {
    const { booking } = await bookClass(req.user!.id, req.params.id);
    return res.status(201).json({ data: booking });
  }),
);

memberRouter.post(
  '/classes/:id/cancel',
  asyncHandler(async (req, res) => {
    const { booking } = await cancelClassBooking(req.user!.id, req.params.id);
    return res.json({ data: booking });
  }),
);

// ---------- PT availability slots ----------
// مواعيد متاحة في يوم معين: نوافذ توفر المدرب ناقص الحصص المحجوزة،
// حصص 60 دقيقة بتبدأ كل ساعة من بداية النافذة (توقيت القاهرة).
memberRouter.get(
  '/pt/trainers/:trainerId/slots',
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Query param date must be YYYY-MM-DD');
    }
    const trainer = await prisma.trainerProfile.findUnique({
      where: { userId: req.params.trainerId },
    });
    if (!trainer) throw notFound('Trainer');
    const [y, m, d] = date.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const windows = await prisma.trainerAvailability.findMany({
      where: { trainerId: req.params.trainerId, weekday },
      orderBy: { startTime: 'asc' },
    });
    const dayStart = cairoLocalToUtc(date, '00:00');
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const booked = await prisma.ptSession.findMany({
      where: {
        trainerId: req.params.trainerId,
        status: 'BOOKED',
        startAt: { lt: dayEnd },
        endAt: { gt: dayStart },
      },
      select: { startAt: true, endAt: true },
    });
    const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const toTime = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    const slots = [];
    for (const w of windows) {
      for (let start = toMinutes(w.startTime); start + 60 <= toMinutes(w.endTime); start += 60) {
        const startAt = cairoLocalToUtc(date, toTime(start));
        const endAt = new Date(startAt.getTime() + 3_600_000);
        if (startAt <= new Date()) continue;
        const taken = booked.some((b) => b.startAt < endAt && b.endAt > startAt);
        if (!taken) {
          slots.push({ startAt, endAt, startTime: toTime(start), endTime: toTime(start + 60) });
        }
      }
    }
    return res.json({ data: { date, dateDisplay: formatDate(dayStart), slots } });
  }),
);
