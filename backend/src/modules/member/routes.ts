import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { forbidden, notFound } from '../../lib/errors';
import { authenticate, authorize, publicUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { activeMembershipFor } from '../../services/memberships';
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
    const data = await prisma.membership.findMany({
      where: { memberId: req.user!.id },
      include: { plan: true, payments: { include: { refunds: true } } },
      orderBy: { endDate: 'desc' },
    });
    return res.json({ data });
  }),
);

memberRouter.post(
  '/membership/request',
  validate(z.object({ planId: z.string().uuid() }).strict()),
  asyncHandler(async (req, res) => {
    // اختيار الباقة بينشئ طلب PENDING_PAYMENT — الأدمن بيسجل الدفع
    const membership = await createMembershipFor(req.user!.id, req.body.planId, req.user!.id);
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
    const data = await Promise.all(
      enrollments.map(async (e) => ({
        ...e,
        remainingSessions: await prisma.$transaction((tx) => remainingCredit(tx, e.id)),
      })),
    );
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
