import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { forbidden, notFound } from '../../lib/errors';
import { authenticate, authorize } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { completeSession, deductSession, cancelSessionFree, listTrainerSlots, ptCreditSummaries } from '../../services/pt';
import { replaceAvailability } from '../admin/routes';
import { audit } from '../../lib/audit';

export const trainerRouter = Router();
trainerRouter.use(authenticate, authorize('TRAINER'));

// المدرب يشوف بياناته وعملاءه بس — فحص الملكية فوق فحص الدور
async function ownSession(req: { user?: { id: string }; params: Record<string, string> }) {
  const session = await prisma.ptSession.findUnique({ where: { id: req.params.id } });
  if (!session) throw notFound('Session');
  if (session.trainerId !== req.user!.id) throw forbidden();
  return session;
}

trainerRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const trainerId = req.user!.id;
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(startOfDay.getTime() + 86_400_000);
    const [todaySessions, activeClients, pendingCommissions] = await Promise.all([
      prisma.ptSession.findMany({
        where: { trainerId, startAt: { gte: startOfDay, lt: endOfDay } },
        include: { member: { select: { name: true } } },
        orderBy: { startAt: 'asc' },
      }),
      prisma.ptEnrollment.findMany({
        where: { trainerId, status: 'ACTIVE', endsAt: { gt: new Date() } },
        select: { memberId: true },
        distinct: ['memberId'],
      }),
      prisma.trainerCommission.aggregate({
        where: { trainerId, status: 'PENDING' },
        _sum: { amount: true },
      }),
    ]);
    return res.json({
      data: {
        todaySessions,
        activeClients: activeClients.length,
        pendingCommissions: pendingCommissions._sum.amount ?? 0,
      },
    });
  }),
);

trainerRouter.get(
  '/clients',
  asyncHandler(async (req, res) => {
    const enrollments = await prisma.ptEnrollment.findMany({
      where: { trainerId: req.user!.id },
      include: { member: { select: { id: true, name: true, email: true, phone: true } }, package: true },
      orderBy: { createdAt: 'desc' },
    });
    const summaries = await ptCreditSummaries(enrollments.map((e) => e.id));
    const data = enrollments.map((e) => ({ ...e, ...summaries.get(e.id) }));
    return res.json({ data });
  }),
);

trainerRouter.get(
  '/clients/:id',
  asyncHandler(async (req, res) => {
    const enrollment = await prisma.ptEnrollment.findFirst({
      where: { trainerId: req.user!.id, memberId: req.params.id },
      include: {
        member: { select: { id: true, name: true, email: true, phone: true } },
        sessions: { orderBy: { startAt: 'desc' } },
      },
    });
    if (!enrollment) throw forbidden('This member is not your client');
    const summary = (await ptCreditSummaries([enrollment.id])).get(enrollment.id);
    return res.json({ data: { ...enrollment, ...summary } });
  }),
);

trainerRouter.get(
  '/schedule',
  asyncHandler(async (req, res) => {
    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : new Date();
    const to = typeof req.query.to === 'string'
      ? new Date(req.query.to)
      : new Date(from.getTime() + 7 * 86_400_000);
    const data = await prisma.ptSession.findMany({
      where: { trainerId: req.user!.id, startAt: { gte: from, lte: to } },
      include: { member: { select: { name: true } } },
      orderBy: { startAt: 'asc' },
    });
    return res.json({ data });
  }),
);

trainerRouter.post(
  '/sessions/:id/complete',
  asyncHandler(async (req, res) => {
    await ownSession(req);
    const session = await completeSession(req.params.id, req.user!.id);
    return res.json({ data: session });
  }),
);

trainerRouter.post(
  '/sessions/:id/no-show',
  asyncHandler(async (req, res) => {
    await ownSession(req);
    const session = await deductSession(req.params.id, req.user!.id, 'NO_SHOW');
    return res.json({ data: session });
  }),
);

trainerRouter.post(
  '/sessions/:id/request-cancel',
  validate(z.object({ reason: z.string().optional() }).strict()),
  asyncHandler(async (req, res) => {
    await ownSession(req);
    // إلغاء المدرب بيرجع الحصة للعضو (من غير خصم)
    const session = await cancelSessionFree(req.params.id, req.user!.id, req.body.reason);
    return res.json({ data: session });
  }),
);

trainerRouter.get(
  '/availability',
  asyncHandler(async (req, res) => {
    const data = await prisma.trainerAvailability.findMany({
      where: { trainerId: req.user!.id },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    });
    return res.json({ data });
  }),
);

trainerRouter.put(
  '/availability',
  validate(z.object({
    windows: z.array(z.object({
      weekday: z.number().int().min(0).max(6),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
    }).strict()),
  }).strict()),
  asyncHandler(async (req, res) => {
    const data = await replaceAvailability(req.user!.id, req.body.windows);
    await audit(req.user!.id, 'TRAINER_AVAILABILITY_UPDATED', 'trainer', req.user!.id);
    return res.json({ data });
  }),
);

trainerRouter.get(
  '/earnings',
  asyncHandler(async (req, res) => {
    const [commissions, payouts] = await Promise.all([
      prisma.trainerCommission.findMany({
        where: { trainerId: req.user!.id },
        include: { session: { include: { member: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.trainerPayout.findMany({
        where: { trainerId: req.user!.id },
        orderBy: { paidAt: 'desc' },
      }),
    ]);
    return res.json({ data: { commissions, payouts } });
  }),
);

trainerRouter.get(
  '/profile',
  asyncHandler(async (req, res) => {
    const profile = await prisma.trainerProfile.findUnique({
      where: { userId: req.user!.id },
      include: { user: { select: { name: true, email: true } } },
    });
    if (!profile) throw notFound('Trainer profile');
    return res.json({ data: profile });
  }),
);

trainerRouter.patch(
  '/profile',
  // المدرب يعدل البيو والتخصص بس — السعر والعمولة الأدمن بيحددهم
  validate(z.object({
    bio: z.string().optional(),
    specialization: z.string().optional(),
    certifications: z.string().optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const profile = await prisma.trainerProfile.update({
      where: { userId: req.user!.id },
      data: req.body,
    });
    return res.json({ data: profile });
  }),
);


trainerRouter.get(
  '/slots',
  asyncHandler(async (req, res) => {
    const result = await listTrainerSlots({
      trainerId: req.user!.id,
      date: typeof req.query.date === 'string' ? req.query.date : '',
      durationMinutes: req.query.durationMinutes === undefined
        ? undefined : Number(req.query.durationMinutes),
      availableOnly: req.query.availableOnly === 'true',
    });
    return res.json({ ...result, data: result.slots });
  }),
);
