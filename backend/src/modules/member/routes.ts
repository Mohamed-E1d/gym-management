import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { ApiError, forbidden, notFound } from '../../lib/errors';
import { config } from '../../config';
import { formatDate } from '../../lib/dates';
import { audit } from '../../lib/audit';
import { authenticate, authorize, publicUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { Prisma } from '@prisma/client';
import {
  activeMembershipFor,
  paidTotalFromPayments,
  withEffectiveStatus,
} from '../../services/memberships';
import {
  buildReceipt,
  createCheckout,
  paymentInclude,
  processPaymentResult,
  withPaymentStatement,
} from '../../services/payments';
import { bookClass, cancelClassBooking, listClasses, listMyClasses, myClassBooking } from '../../services/classes';
import { bookSession, listTrainerSlots, memberCancelSession, ptCreditSummaries, rescheduleSession } from '../../services/pt';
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
    // available = remaining − upcoming booked: الحجز القائم بيقلل
    // المتاح للعرض من غير ما يخصم من الـledger.
    const summary = enrollment
      ? (await ptCreditSummaries([enrollment.id])).get(enrollment.id)!
      : null;
    return res.json({
      data: {
        membership: membership ? withEffectiveStatus(membership) : null,
        ptEnrollment: enrollment ? { ...enrollment, ...summary } : null,
        remainingSessions: summary?.remainingSessions ?? null,
        upcomingBooked: summary?.upcomingBooked ?? null,
        availableSessions: summary?.availableSessions ?? null,
        availableToBook: summary?.availableToBook ?? null,
        nextSession,
      },
    });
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
        ...withEffectiveStatus(m),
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
    // remainingSessions رصيد الـledger، وavailableSessions هو المتاح
    // للحجز بعد الحجوزات القائمة (remaining − upcomingBooked) — العرض
    // يستخدم available عشان حجز قائم ما يظهرش الباقة كاملة.
    const summaries = await ptCreditSummaries(enrollments.map((e) => e.id));
    const data = enrollments.map((e) => ({
      ...e,
      ...summaries.get(e.id),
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
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
    if (!['all', 'upcoming', 'past'].includes(scope)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'scope must be all, upcoming, or past');
    }
    if (
      typeof req.query.status === 'string'
      && !['BOOKED', 'COMPLETED', 'CANCELLED', 'LATE_CANCELLED', 'NO_SHOW'].includes(req.query.status)
    ) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid PT session status filter');
    }
    const now = new Date();
    const rows = await prisma.ptSession.findMany({
      where: {
        memberId: req.user!.id,
        ...(typeof req.query.status === 'string'
          ? { status: req.query.status as Prisma.EnumPtSessionStatusFilter['equals'] }
          : {}),
        ...(scope === 'upcoming' ? { startAt: { gte: now } } : {}),
        ...(scope === 'past' ? { startAt: { lt: now } } : {}),
      },
      include: {
        trainer: { include: { user: { select: { id: true, name: true } } } },
        enrollment: { include: { package: true } },
      },
      orderBy: { startAt: scope === 'past' ? 'desc' : 'asc' },
    });
    const data = rows.map((row) => ({
      ...row,
      trainerName: row.trainer.user.name,
      packageName: row.enrollment.package.name,
    }));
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
    const session = await rescheduleSession(
      req.params.id, req.user!.id, new Date(req.body.startAt),
    );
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
    const rows = await prisma.payment.findMany({
      where: {
        OR: [
          { membership: { memberId: req.user!.id } },
          { ptEnrollment: { memberId: req.user!.id } },
        ],
      },
      include: paymentInclude,
      orderBy: { paidAt: 'desc' },
    });
    return res.json({ data: rows.map(withPaymentStatement) });
  }),
);

memberRouter.get(
  '/payments/:id/receipt',
  asyncHandler(async (req, res) => {
    if (!z.string().uuid().safeParse(req.params.id).success) throw notFound('Payment');
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.id },
      include: { membership: true, ptEnrollment: true },
    });
    if (!payment) throw notFound('Payment');
    const ownerId = payment.membership?.memberId ?? payment.ptEnrollment?.memberId;
    if (ownerId !== req.user!.id) throw forbidden();
    return res.json({ data: await buildReceipt(payment.id) });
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

// كلاساتي وحالة حجز كلاس معين — قبل /classes/:id عشان my ما تتاخدش id.
memberRouter.get(
  '/classes/my',
  asyncHandler(async (req, res) => {
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'upcoming';
    if (!['upcoming', 'past', 'all'].includes(scope)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'scope must be upcoming, past, or all');
    }
    const data = await listMyClasses(req.user!.id, {
      scope: scope as 'upcoming' | 'past' | 'all',
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    });
    return res.json({ data });
  }),
);

memberRouter.get(
  '/classes/:id/booking',
  asyncHandler(async (req, res) => {
    const result = await myClassBooking(req.user!.id, req.params.id);
    return res.json({ data: result.booking, ...result });
  }),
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
    const { booking, waitlistPromoted } = await cancelClassBooking(req.user!.id, req.params.id);
    return res.json({ data: booking, waitlistPromoted });
  }),
);

memberRouter.delete(
  '/classes/:id/booking',
  asyncHandler(async (req, res) => {
    const { booking, waitlistPromoted } = await cancelClassBooking(req.user!.id, req.params.id);
    return res.json({ data: booking, waitlistPromoted });
  }),
);

// ---------- PT availability slots ----------
// العقد: data مصفوفة slots مباشرة (الفرونت بيقراها كده)، ومعاها
// slots/date/trainer كـmetadata. كل slot فيه available وسبب الرفض.
memberRouter.get(
  '/pt/trainers/:trainerId/slots',
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    let durationMinutes = req.query.durationMinutes === undefined
      ? undefined
      : Number(req.query.durationMinutes);
    if (typeof req.query.enrollmentId === 'string') {
      if (!z.string().uuid().safeParse(req.query.enrollmentId).success) {
        throw notFound('PT enrollment');
      }
      const enrollment = await prisma.ptEnrollment.findUnique({
        where: { id: req.query.enrollmentId },
        include: { package: true },
      });
      if (!enrollment) throw notFound('PT enrollment');
      if (enrollment.memberId !== req.user!.id) throw forbidden();
      if (enrollment.trainerId !== req.params.trainerId) {
        throw new ApiError(409, 'PT_TRAINER_MISMATCH', 'This enrollment belongs to a different trainer');
      }
      durationMinutes = durationMinutes ?? enrollment.package.durationMinutes;
    }
    const result = await listTrainerSlots({
      trainerId: req.params.trainerId,
      date,
      durationMinutes,
      memberId: req.user!.id,
      availableOnly: req.query.availableOnly === 'true',
    });
    return res.json({ ...result, data: result.slots });
  }),
);
