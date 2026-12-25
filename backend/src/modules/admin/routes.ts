import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { asyncHandler, listResponse, parsePagination } from '../../lib/http';
import { ApiError, conflict, notFound } from '../../lib/errors';
import { authenticate, authorize, publicUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { audit } from '../../lib/audit';
import { notify } from '../../lib/notify';
import { isMembershipActive, membershipWindow, ptPackagePrice, renewalWindow } from '../../lib/business';
import {
  activeMembershipFor,
  maybeActivateMembership,
  maybeActivatePtEnrollment,
  paidTotal,
} from '../../services/memberships';
import { assertTrainerCanAccept, cancelSessionFree, remainingCredit } from '../../services/pt';

export const adminRouter = Router();
adminRouter.use(authenticate, authorize('ADMIN'));

const uuid = z.string().uuid();
const money = z.coerce.number().positive();

// ---------- Members & accounts ----------
const createMemberSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  phone: z.string().optional(),
}).strict();

adminRouter.get(
  '/members',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const where: Prisma.UserWhereInput = {
      role: 'MEMBER',
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { phone: { contains: q } },
            ],
          }
        : {}),
    };
    const [members, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: 'desc' },
        include: {
          memberships: { orderBy: { endDate: 'desc' }, take: 1 },
          assignedTrainer: { include: { user: { select: { name: true } } } },
        },
      }),
      prisma.user.count({ where }),
    ]);
    return listResponse(
      res,
      members.map((m) => ({
        ...publicUser(m),
        currentMembership: m.memberships[0] ?? null,
        trainerName: m.assignedTrainer?.user.name ?? null,
      })),
      total,
      page,
      pageSize,
    );
  }),
);

adminRouter.post(
  '/members',
  validate(createMemberSchema),
  asyncHandler(async (req, res) => {
    const data = req.body as z.infer<typeof createMemberSchema>;
    const member = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        phone: data.phone,
        passwordHash: await bcrypt.hash(data.password, 10),
        role: 'MEMBER',
      },
    });
    await audit(req.user!.id, 'MEMBER_CREATED', 'user', member.id);
    return res.status(201).json({ data: publicUser(member) });
  }),
);

adminRouter.get(
  '/members/:id',
  asyncHandler(async (req, res) => {
    const member = await prisma.user.findFirst({
      where: { id: req.params.id, role: 'MEMBER' },
      include: {
        memberships: { include: { plan: true, payments: true }, orderBy: { endDate: 'desc' } },
        ptEnrollments: { include: { trainer: { include: { user: { select: { name: true } } } }, package: true } },
        attendance: { orderBy: { checkInAt: 'desc' }, take: 20 },
      },
    });
    if (!member) throw notFound('Member');
    return res.json({ data: { ...publicUser(member), memberships: member.memberships, ptEnrollments: member.ptEnrollments, attendance: member.attendance } });
  }),
);

const patchMemberSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
}).strict();

adminRouter.patch(
  '/members/:id',
  validate(patchMemberSchema),
  asyncHandler(async (req, res) => {
    const member = await prisma.user.update({
      where: { id: req.params.id },
      data: req.body,
    });
    await audit(req.user!.id, 'MEMBER_UPDATED', 'user', member.id, req.body);
    return res.json({ data: publicUser(member) });
  }),
);

adminRouter.post(
  '/members/:id/assign-trainer',
  validate(z.object({ trainerId: uuid.nullable() }).strict()),
  asyncHandler(async (req, res) => {
    const member = await prisma.user.update({
      where: { id: req.params.id },
      data: { assignedTrainerId: req.body.trainerId },
    });
    await audit(req.user!.id, 'TRAINER_ASSIGNED', 'user', member.id, req.body);
    return res.json({ data: publicUser(member) });
  }),
);

// ---------- Trainers ----------
const createTrainerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  specialization: z.string().optional(),
  experienceYears: z.number().int().min(0).default(0),
  certifications: z.string().optional(),
  bio: z.string().optional(),
  sessionPrice: money,
  maxActiveClients: z.number().int().positive().default(20),
  commissionRate: z.coerce.number().min(0).max(100).default(40),
}).strict();

adminRouter.get(
  '/trainers',
  asyncHandler(async (_req, res) => {
    const trainers = await prisma.trainerProfile.findMany({
      include: { user: { select: { name: true, email: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return res.json({ data: trainers });
  }),
);

adminRouter.post(
  '/trainers',
  validate(createTrainerSchema),
  asyncHandler(async (req, res) => {
    const d = req.body as z.infer<typeof createTrainerSchema>;
    const trainer = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: d.name,
          email: d.email.toLowerCase(),
          passwordHash: await bcrypt.hash(d.password, 10),
          role: 'TRAINER',
        },
      });
      return tx.trainerProfile.create({
        data: {
          userId: user.id,
          specialization: d.specialization,
          experienceYears: d.experienceYears,
          certifications: d.certifications,
          bio: d.bio,
          sessionPrice: d.sessionPrice,
          maxActiveClients: d.maxActiveClients,
          commissionRate: d.commissionRate,
        },
        include: { user: { select: { name: true, email: true } } },
      });
    });
    await audit(req.user!.id, 'TRAINER_CREATED', 'trainer', trainer.userId);
    return res.status(201).json({ data: trainer });
  }),
);

const patchTrainerSchema = z.object({
  specialization: z.string().optional(),
  experienceYears: z.number().int().min(0).optional(),
  certifications: z.string().optional(),
  bio: z.string().optional(),
  sessionPrice: money.optional(),
  maxActiveClients: z.number().int().positive().optional(),
  acceptingClients: z.boolean().optional(),
  commissionRate: z.coerce.number().min(0).max(100).optional(),
}).strict();

adminRouter.patch(
  '/trainers/:id',
  validate(patchTrainerSchema),
  asyncHandler(async (req, res) => {
    const trainer = await prisma.trainerProfile.update({
      where: { userId: req.params.id },
      data: req.body,
    });
    await audit(req.user!.id, 'TRAINER_UPDATED', 'trainer', trainer.userId, req.body);
    return res.json({ data: trainer });
  }),
);

const availabilitySchema = z.object({
  windows: z.array(
    z.object({
      weekday: z.number().int().min(0).max(6),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      endTime: z.string().regex(/^\d{2}:\d{2}$/),
    }).strict(),
  ),
}).strict();

export async function replaceAvailability(trainerId: string, windows: { weekday: number; startTime: string; endTime: string }[]) {
  return prisma.$transaction(async (tx) => {
    await tx.trainerAvailability.deleteMany({ where: { trainerId } });
    if (windows.length) {
      await tx.trainerAvailability.createMany({
        data: windows.map((w) => ({ trainerId, ...w })),
      });
    }
    return tx.trainerAvailability.findMany({ where: { trainerId }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] });
  });
}

adminRouter.get(
  '/trainers/:id/availability',
  asyncHandler(async (req, res) => {
    const data = await prisma.trainerAvailability.findMany({
      where: { trainerId: req.params.id },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    });
    return res.json({ data });
  }),
);

adminRouter.put(
  '/trainers/:id/availability',
  validate(availabilitySchema),
  asyncHandler(async (req, res) => {
    const data = await replaceAvailability(req.params.id, req.body.windows);
    return res.json({ data });
  }),
);

// ---------- Membership plans & memberships ----------
const planSchema = z.object({
  name: z.string().min(2),
  price: money,
  durationDays: z.number().int().positive(),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
}).strict();

adminRouter.get(
  '/membership-plans',
  asyncHandler(async (_req, res) => {
    const data = await prisma.membershipPlan.findMany({ orderBy: { durationDays: 'asc' } });
    return res.json({ data });
  }),
);

adminRouter.post(
  '/membership-plans',
  validate(planSchema),
  asyncHandler(async (req, res) => {
    const plan = await prisma.membershipPlan.create({ data: req.body });
    return res.status(201).json({ data: plan });
  }),
);

adminRouter.patch(
  '/membership-plans/:id',
  validate(planSchema.partial()),
  asyncHandler(async (req, res) => {
    // تعديل السعر بيأثر على المشتريات الجديدة بس (القديمة snapshot)
    const plan = await prisma.membershipPlan.update({ where: { id: req.params.id }, data: req.body });
    await audit(req.user!.id, 'PLAN_UPDATED', 'membership_plan', plan.id, req.body);
    return res.json({ data: plan });
  }),
);

adminRouter.get(
  '/memberships',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const where: Prisma.MembershipWhereInput = status
      ? { status: status as Prisma.EnumMembershipStatusFilter['equals'] }
      : {};
    const [data, total] = await Promise.all([
      prisma.membership.findMany({
        where, skip, take,
        orderBy: { endDate: 'asc' },
        include: { member: { select: { name: true, email: true } }, plan: true },
      }),
      prisma.membership.count({ where }),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

export async function createMembershipFor(memberId: string, planId: string, createdById: string | null) {
  const plan = await prisma.membershipPlan.findUnique({ where: { id: planId } });
  if (!plan || !plan.isActive) throw notFound('Membership plan');
  const current = await prisma.membership.findFirst({
    where: { memberId, status: 'ACTIVE' },
    orderBy: { endDate: 'desc' },
  });
  const window =
    current && isMembershipActive(current)
      ? renewalWindow(current.endDate, plan.durationDays)
      : membershipWindow(new Date(), plan.durationDays);
  return prisma.membership.create({
    data: {
      memberId,
      planId,
      ...window,
      status: 'PENDING_PAYMENT',
      priceSnapshot: plan.price,
      createdById,
    },
    include: { plan: true },
  });
}

adminRouter.post(
  '/memberships',
  validate(z.object({ memberId: uuid, planId: uuid }).strict()),
  asyncHandler(async (req, res) => {
    const membership = await createMembershipFor(req.body.memberId, req.body.planId, req.user!.id);
    await audit(req.user!.id, 'MEMBERSHIP_CREATED', 'membership', membership.id);
    return res.status(201).json({ data: membership });
  }),
);

adminRouter.get(
  '/memberships/:id',
  asyncHandler(async (req, res) => {
    const membership = await prisma.membership.findUnique({
      where: { id: req.params.id },
      include: { member: { select: { name: true, email: true } }, plan: true, payments: { include: { refunds: true } } },
    });
    if (!membership) throw notFound('Membership');
    const paid = await prisma.$transaction((tx) => paidTotal(tx, { membershipId: membership.id }));
    return res.json({
      data: { ...membership, paidTotal: paid, balance: membership.priceSnapshot.minus(paid) },
    });
  }),
);

adminRouter.post(
  '/memberships/:id/renew',
  validate(z.object({ planId: uuid }).strict()),
  asyncHandler(async (req, res) => {
    const current = await prisma.membership.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Membership');
    const membership = await createMembershipFor(current.memberId, req.body.planId, req.user!.id);
    return res.status(201).json({ data: membership });
  }),
);

adminRouter.post(
  '/memberships/:id/cancel',
  asyncHandler(async (req, res) => {
    // الإلغاء ما يمسحش السجل المالي
    const membership = await prisma.membership.update({
      where: { id: req.params.id },
      data: { status: 'CANCELLED' },
    });
    await audit(req.user!.id, 'MEMBERSHIP_CANCELLED', 'membership', membership.id);
    return res.json({ data: membership });
  }),
);

// ---------- Personal training ----------
const ptPackageSchema = z.object({
  name: z.string().min(2),
  sessionCount: z.number().int().positive(),
  validityDays: z.number().int().positive(),
  discountPercent: z.coerce.number().min(0).max(90).default(0),
  durationMinutes: z.number().int().positive().default(60),
  isActive: z.boolean().default(true),
}).strict();

adminRouter.get(
  '/pt-packages',
  asyncHandler(async (_req, res) => {
    const data = await prisma.ptPackage.findMany({ orderBy: { sessionCount: 'asc' } });
    return res.json({ data });
  }),
);

adminRouter.post(
  '/pt-packages',
  validate(ptPackageSchema),
  asyncHandler(async (req, res) => {
    const pkg = await prisma.ptPackage.create({ data: req.body });
    return res.status(201).json({ data: pkg });
  }),
);

adminRouter.patch(
  '/pt-packages/:id',
  validate(ptPackageSchema.partial()),
  asyncHandler(async (req, res) => {
    const pkg = await prisma.ptPackage.update({ where: { id: req.params.id }, data: req.body });
    return res.json({ data: pkg });
  }),
);

export async function createPtEnrollmentFor(
  memberId: string,
  trainerId: string,
  packageId: string,
  createdById: string | null,
) {
  return prisma.$transaction(async (tx) => {
    const pkg = await tx.ptPackage.findUnique({ where: { id: packageId } });
    if (!pkg || !pkg.isActive) throw notFound('PT package');
    const trainer = await assertTrainerCanAccept(tx, trainerId, memberId);
    const totalPrice = ptPackagePrice(trainer.sessionPrice, pkg.sessionCount, pkg.discountPercent);
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + pkg.validityDays * 86_400_000);
    return tx.ptEnrollment.create({
      data: {
        memberId,
        trainerId,
        packageId,
        purchasedSessions: pkg.sessionCount,
        sessionPriceSnapshot: trainer.sessionPrice,
        discountSnapshot: pkg.discountPercent,
        commissionRateSnapshot: trainer.commissionRate,
        totalPrice,
        startsAt,
        endsAt,
        status: 'PENDING_PAYMENT',
        createdById,
      },
      include: { package: true, trainer: { include: { user: { select: { name: true } } } } },
    });
  });
}

adminRouter.get(
  '/pt-enrollments',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const [data, total] = await Promise.all([
      prisma.ptEnrollment.findMany({
        skip, take,
        orderBy: { createdAt: 'desc' },
        include: {
          member: { select: { name: true } },
          trainer: { include: { user: { select: { name: true } } } },
          package: true,
        },
      }),
      prisma.ptEnrollment.count(),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

adminRouter.post(
  '/pt-enrollments',
  validate(z.object({ memberId: uuid, trainerId: uuid, packageId: uuid }).strict()),
  asyncHandler(async (req, res) => {
    const enrollment = await createPtEnrollmentFor(
      req.body.memberId, req.body.trainerId, req.body.packageId, req.user!.id,
    );
    await audit(req.user!.id, 'PT_ENROLLMENT_CREATED', 'pt_enrollment', enrollment.id);
    return res.status(201).json({ data: enrollment });
  }),
);

adminRouter.get(
  '/pt-enrollments/:id',
  asyncHandler(async (req, res) => {
    const enrollment = await prisma.ptEnrollment.findUnique({
      where: { id: req.params.id },
      include: {
        member: { select: { name: true, email: true } },
        trainer: { include: { user: { select: { name: true } } } },
        package: true,
        sessions: { orderBy: { startAt: 'asc' } },
        creditTransactions: { orderBy: { createdAt: 'asc' } },
        payments: { include: { refunds: true } },
      },
    });
    if (!enrollment) throw notFound('PT enrollment');
    const remaining = await prisma.$transaction((tx) => remainingCredit(tx, enrollment.id));
    return res.json({ data: { ...enrollment, remainingSessions: remaining } });
  }),
);

adminRouter.post(
  '/pt-enrollments/:id/extend',
  validate(z.object({ days: z.number().int().positive() }).strict()),
  asyncHandler(async (req, res) => {
    const current = await prisma.ptEnrollment.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('PT enrollment');
    const enrollment = await prisma.ptEnrollment.update({
      where: { id: current.id },
      data: {
        endsAt: new Date(current.endsAt.getTime() + req.body.days * 86_400_000),
        status: current.status === 'EXPIRED' ? 'ACTIVE' : current.status,
      },
    });
    await audit(req.user!.id, 'PT_ENROLLMENT_EXTENDED', 'pt_enrollment', enrollment.id, req.body);
    return res.json({ data: enrollment });
  }),
);

adminRouter.get(
  '/pt-sessions',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const where: Prisma.PtSessionWhereInput = {
      ...(typeof req.query.trainerId === 'string' ? { trainerId: req.query.trainerId } : {}),
      ...(typeof req.query.memberId === 'string' ? { memberId: req.query.memberId } : {}),
      ...(typeof req.query.status === 'string'
        ? { status: req.query.status as Prisma.EnumPtSessionStatusFilter['equals'] }
        : {}),
    };
    const [data, total] = await Promise.all([
      prisma.ptSession.findMany({
        where, skip, take,
        orderBy: { startAt: 'asc' },
        include: {
          member: { select: { name: true } },
          trainer: { include: { user: { select: { name: true } } } },
        },
      }),
      prisma.ptSession.count({ where }),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

adminRouter.post(
  '/pt-sessions/:id/cancel',
  validate(z.object({ reason: z.string().optional() }).strict()),
  asyncHandler(async (req, res) => {
    const session = await cancelSessionFree(req.params.id, req.user!.id, req.body.reason);
    await notify(session.memberId, 'SESSION_CANCELLED', 'Session cancelled', 'The gym cancelled your session. Your credit was kept.', 'pt_session', session.id);
    return res.json({ data: session });
  }),
);

// ---------- Attendance ----------
adminRouter.get(
  '/attendance',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const [data, total, currentlyIn] = await Promise.all([
      prisma.attendance.findMany({
        skip, take,
        orderBy: { checkInAt: 'desc' },
        include: { member: { select: { name: true, phone: true } } },
      }),
      prisma.attendance.count(),
      prisma.attendance.findMany({
        where: { checkOutAt: null },
        include: { member: { select: { name: true, phone: true } } },
        orderBy: { checkInAt: 'asc' },
      }),
    ]);
    return res.json({ data, page, pageSize, total, currentlyIn });
  }),
);

adminRouter.post(
  '/attendance/check-in',
  validate(z.object({ memberId: uuid }).strict()),
  asyncHandler(async (req, res) => {
    const member = await prisma.user.findFirst({
      where: { id: req.body.memberId, role: 'MEMBER' },
    });
    if (!member) throw notFound('Member');
    if (member.status !== 'ACTIVE') {
      throw new ApiError(403, 'FORBIDDEN', 'This member account is suspended');
    }
    const membership = await activeMembershipFor(member.id);
    if (!membership) {
      throw conflict('MEMBERSHIP_EXPIRED', 'This member has no active paid membership');
    }
    try {
      const attendance = await prisma.attendance.create({
        data: { memberId: member.id, recordedById: req.user!.id },
        include: { member: { select: { name: true } } },
      });
      return res.status(201).json({ data: attendance });
    } catch (err) {
      // الفهرس الجزئي في الداتابيز: حضور مفتوح واحد بس لكل عضو
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw conflict('ALREADY_CHECKED_IN', 'This member is already checked in');
      }
      throw err;
    }
  }),
);

adminRouter.post(
  '/attendance/:id/check-out',
  asyncHandler(async (req, res) => {
    const attendance = await prisma.attendance.update({
      where: { id: req.params.id },
      data: { checkOutAt: new Date() },
    });
    return res.json({ data: attendance });
  }),
);

// ---------- Money ----------
const paymentSchema = z.object({
  membershipId: uuid.optional(),
  ptEnrollmentId: uuid.optional(),
  amount: money,
  method: z.enum(['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER']),
}).strict().refine((d) => Boolean(d.membershipId) !== Boolean(d.ptEnrollmentId), {
  message: 'Payment must link to exactly one of membership or PT enrollment',
});

function receiptNumber() {
  return `IRH-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

adminRouter.get(
  '/payments',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const [data, total] = await Promise.all([
      prisma.payment.findMany({
        skip, take,
        orderBy: { paidAt: 'desc' },
        include: {
          refunds: true,
          membership: { include: { member: { select: { name: true } } } },
          ptEnrollment: { include: { member: { select: { name: true } } } },
        },
      }),
      prisma.payment.count(),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

adminRouter.post(
  '/payments',
  validate(paymentSchema),
  asyncHandler(async (req, res) => {
    const d = req.body as z.infer<typeof paymentSchema>;
    const idempotencyKey = req.headers['idempotency-key'];
    if (typeof idempotencyKey === 'string') {
      const existing = await prisma.payment.findUnique({ where: { idempotencyKey } });
      if (existing) return res.json({ data: existing });
    }
    const payment = await prisma.$transaction(async (tx) => {
      const created = await tx.payment.create({
        data: {
          membershipId: d.membershipId,
          ptEnrollmentId: d.ptEnrollmentId,
          amount: d.amount,
          method: d.method,
          receiptNumber: receiptNumber(),
          idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : null,
          createdById: req.user!.id,
        },
      });
      if (d.membershipId) await maybeActivateMembership(tx, d.membershipId);
      if (d.ptEnrollmentId) await maybeActivatePtEnrollment(tx, d.ptEnrollmentId);
      return created;
    });
    await audit(req.user!.id, 'PAYMENT_RECORDED', 'payment', payment.id, { amount: d.amount, method: d.method });
    return res.status(201).json({ data: payment });
  }),
);

adminRouter.get(
  '/payments/:id/receipt',
  asyncHandler(async (req, res) => {
    const payment = await prisma.payment.findUnique({
      where: { id: req.params.id },
      include: {
        refunds: true,
        membership: { include: { member: { select: { name: true } }, plan: true } },
        ptEnrollment: {
          include: {
            member: { select: { name: true } },
            package: true,
            trainer: { include: { user: { select: { name: true } } } },
          },
        },
      },
    });
    if (!payment) throw notFound('Payment');
    const settings = await prisma.gymSettings.findUnique({ where: { id: 1 } });
    return res.json({ data: { gymName: settings?.gymName ?? 'IRON HOUSE', currency: settings?.currency ?? 'EGP', payment } });
  }),
);

adminRouter.post(
  '/payments/:id/refunds',
  validate(z.object({ amount: money, reason: z.string().min(2) }).strict()),
  asyncHandler(async (req, res) => {
    const refund = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: req.params.id },
        include: { refunds: true },
      });
      if (!payment) throw notFound('Payment');
      const alreadyRefunded = payment.refunds.reduce(
        (s, r) => s.plus(r.amount), new Prisma.Decimal(0),
      );
      if (alreadyRefunded.plus(req.body.amount).gt(payment.amount)) {
        throw conflict('REFUND_EXCEEDS_PAYMENT', 'Refund exceeds the remaining payment amount');
      }
      // الاسترجاع سجل جديد — الدفعة الأصلية ما تتعدلش ولا تتمسح
      const created = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amount: req.body.amount,
          reason: req.body.reason,
          createdById: req.user!.id,
        },
      });
      const totalRefunded = alreadyRefunded.plus(req.body.amount);
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: totalRefunded.gte(payment.amount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED' },
      });
      return created;
    });
    await audit(req.user!.id, 'REFUND_RECORDED', 'refund', refund.id, req.body);
    return res.status(201).json({ data: refund });
  }),
);

adminRouter.get(
  '/commissions',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const where: Prisma.TrainerCommissionWhereInput = {
      ...(typeof req.query.trainerId === 'string' ? { trainerId: req.query.trainerId } : {}),
      ...(typeof req.query.status === 'string'
        ? { status: req.query.status as Prisma.EnumCommissionStatusFilter['equals'] }
        : {}),
    };
    const [data, total] = await Promise.all([
      prisma.trainerCommission.findMany({
        where, skip, take,
        orderBy: { createdAt: 'desc' },
        include: {
          trainer: { include: { user: { select: { name: true } } } },
          session: { include: { member: { select: { name: true } } } },
        },
      }),
      prisma.trainerCommission.count({ where }),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

adminRouter.get(
  '/payouts',
  asyncHandler(async (_req, res) => {
    const data = await prisma.trainerPayout.findMany({
      orderBy: { paidAt: 'desc' },
      include: {
        trainer: { include: { user: { select: { name: true } } } },
        items: { include: { commission: true } },
      },
    });
    return res.json({ data });
  }),
);

adminRouter.post(
  '/payouts',
  validate(z.object({
    trainerId: uuid,
    commissionIds: z.array(uuid).min(1),
    method: z.enum(['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER']),
  }).strict()),
  asyncHandler(async (req, res) => {
    const payout = await prisma.$transaction(async (tx) => {
      const commissions = await tx.trainerCommission.findMany({
        where: { id: { in: req.body.commissionIds }, trainerId: req.body.trainerId, status: 'PENDING' },
      });
      if (commissions.length !== req.body.commissionIds.length) {
        throw conflict('COMMISSION_NOT_PENDING', 'Some commissions are not pending for this trainer');
      }
      const totalAmount = commissions.reduce((s, c) => s.plus(c.amount), new Prisma.Decimal(0));
      const created = await tx.trainerPayout.create({
        data: {
          trainerId: req.body.trainerId,
          totalAmount,
          method: req.body.method,
          createdById: req.user!.id,
          items: { create: commissions.map((c) => ({ commissionId: c.id })) },
        },
        include: { items: true },
      });
      // commissionId unique في بنود الصرف: العمولة ما تتصرفش مرتين
      await tx.trainerCommission.updateMany({
        where: { id: { in: req.body.commissionIds } },
        data: { status: 'PAID' },
      });
      await notify(req.body.trainerId, 'PAYOUT_ISSUED', 'Payout issued', `You received ${totalAmount.toString()} EGP in commissions.`, 'trainer_payout', created.id, tx);
      return created;
    });
    await audit(req.user!.id, 'PAYOUT_ISSUED', 'trainer_payout', payout.id);
    return res.status(201).json({ data: payout });
  }),
);

// ---------- Reports, audit, settings ----------
adminRouter.get(
  '/reports/overview',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const in7Days = new Date(now.getTime() + 7 * 86_400_000);
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const [members, active, expiringSoon, expired, todayAttendance, revenue, recentPayments] =
      await Promise.all([
        prisma.user.count({ where: { role: 'MEMBER' } }),
        prisma.membership.count({ where: { status: 'ACTIVE', endDate: { gte: now } } }),
        prisma.membership.count({ where: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } } }),
        prisma.membership.count({ where: { OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', endDate: { lt: now } }] } }),
        prisma.attendance.count({ where: { checkInAt: { gte: startOfDay } } }),
        prisma.payment.aggregate({ _sum: { amount: true } }),
        prisma.payment.findMany({ orderBy: { paidAt: 'desc' }, take: 5 }),
      ]);
    return res.json({
      data: {
        members, activeMemberships: active, expiringSoon, expiredMemberships: expired,
        todayAttendance, totalRevenue: revenue._sum.amount ?? 0, recentPayments,
      },
    });
  }),
);

adminRouter.get(
  '/reports/revenue',
  asyncHandler(async (req, res) => {
    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : new Date(0);
    const to = typeof req.query.to === 'string' ? new Date(req.query.to) : new Date();
    const payments = await prisma.payment.findMany({
      where: { paidAt: { gte: from, lte: to } },
      include: { refunds: true },
    });
    const gross = payments.reduce((s, p) => s.plus(p.amount), new Prisma.Decimal(0));
    const refunds = payments.reduce(
      (s, p) => s.plus(p.refunds.reduce((a, r) => a.plus(r.amount), new Prisma.Decimal(0))),
      new Prisma.Decimal(0),
    );
    const pendingMemberships = await prisma.membership.findMany({ where: { status: 'PENDING_PAYMENT' } });
    const outstanding = pendingMemberships.reduce((s, m) => s.plus(m.priceSnapshot), new Prisma.Decimal(0));
    return res.json({ data: { gross, refunds, net: gross.minus(refunds), outstanding, payments: payments.length } });
  }),
);

for (const area of ['memberships', 'attendance', 'pt', 'trainers'] as const) {
  adminRouter.get(
    `/reports/${area}`,
    asyncHandler(async (_req, res) => {
      if (area === 'memberships') {
        const byStatus = await prisma.membership.groupBy({ by: ['status'], _count: true });
        return res.json({ data: { byStatus } });
      }
      if (area === 'attendance') {
        const [total, currentlyIn] = await Promise.all([
          prisma.attendance.count(),
          prisma.attendance.count({ where: { checkOutAt: null } }),
        ]);
        return res.json({ data: { total, currentlyIn } });
      }
      if (area === 'pt') {
        const byStatus = await prisma.ptSession.groupBy({ by: ['status'], _count: true });
        const enrollments = await prisma.ptEnrollment.count({ where: { status: 'ACTIVE' } });
        return res.json({ data: { sessionsByStatus: byStatus, activeEnrollments: enrollments } });
      }
      const trainers = await prisma.trainerProfile.findMany({
        include: {
          user: { select: { name: true } },
          commissions: { where: { status: 'PENDING' } },
          _count: { select: { ptEnrollments: true, ptSessions: true } },
        },
      });
      return res.json({ data: { trainers } });
    }),
  );
}

adminRouter.get(
  '/reports/export.csv',
  asyncHandler(async (_req, res) => {
    const payments = await prisma.payment.findMany({
      orderBy: { paidAt: 'desc' },
      include: {
        membership: { include: { member: { select: { name: true } } } },
        ptEnrollment: { include: { member: { select: { name: true } } } },
      },
    });
    const lines = ['receipt_number,paid_at,member,amount,method,status'];
    for (const p of payments) {
      const member = p.membership?.member.name ?? p.ptEnrollment?.member.name ?? '';
      lines.push([p.receiptNumber, p.paidAt.toISOString(), `"${member}"`, p.amount.toString(), p.method, p.status].join(','));
    }
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="iron-house-payments.csv"');
    return res.send(lines.join('\n'));
  }),
);

adminRouter.get(
  '/audit-logs',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const [data, total] = await Promise.all([
      prisma.auditLog.findMany({
        skip, take,
        orderBy: { createdAt: 'desc' },
        include: { actor: { select: { name: true, role: true } } },
      }),
      prisma.auditLog.count(),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);

adminRouter.get(
  '/settings',
  asyncHandler(async (_req, res) => {
    const settings = await prisma.gymSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1 },
    });
    return res.json({ data: settings });
  }),
);

adminRouter.patch(
  '/settings',
  validate(z.object({
    gymName: z.string().min(2).optional(),
    currency: z.string().length(3).optional(),
    defaultCommissionRate: z.coerce.number().min(0).max(100).optional(),
    cancellationWindowHours: z.number().int().positive().optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const settings = await prisma.gymSettings.upsert({
      where: { id: 1 },
      update: req.body,
      create: { id: 1, ...req.body },
    });
    await audit(req.user!.id, 'SETTINGS_UPDATED', 'gym_settings', '1', req.body);
    return res.json({ data: settings });
  }),
);
