import crypto from 'node:crypto';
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
import { emailReceipt, receiptNumber } from '../../services/payments';
import { expiringMemberships, runRenewalReminders } from '../../services/reminders';
import { formatDate } from '../../lib/dates';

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

// حذف بيانات عضو الشخصية نهائيًا (طلب حذف / تنظيف حسابات تجريبية):
// - لو مفيش سجل مالي حقيقي (دفعات مكتملة غير sandbox أو عمولات مدربين)
//   الصف بيتمسح خالص وكل المرتبط بيه بيتمسح cascade.
// - لو فيه سجل مالي حقيقي، السجل المالي بيبقى لكن من غير أي بيانات
//   شخصية: الاسم/الإيميل/التليفون/تاريخ الميلاد/QR/كلمة المرور بتتبدل
//   بقيم مجهولة والحساب بيتوقف — الفلوس تفضل قابلة للمراجعة.
// في الحالتين: الجلسات وتوكنات الاستعادة والإشعارات بتتمسح، وصفوف
// email_outbox اللي راحت لإيميل العضو (فيها رابط استعادة بتوكن صريح)
// بتتمسح، وبيانات الـaudit القديمة الخاصة بالعضو بتتفرّغ. الـaudit
// نفسه بيسجل عملية الحذف وطريقتها بس، من غير أي بيانات شخصية.
adminRouter.delete(
  '/members/:id',
  asyncHandler(async (req, res) => {
    const member = await prisma.user.findFirst({
      where: { id: req.params.id, role: 'MEMBER' },
    });
    if (!member) throw notFound('Member');

    const mode = await prisma.$transaction(async (tx) => {
      const [realPayments, commissions] = await Promise.all([
        tx.payment.count({
          where: {
            status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
            AND: [
              // دفعات الـsandbox فلوس تجريبية مش سجل مالي حقيقي.
              // provider=null (كاش/كارت عند الأدمن) سجل حقيقي — وNOT
              // لوحدها كانت هتستبعده لأن NOT (NULL = 'sandbox') = NULL.
              { OR: [{ provider: null }, { provider: { not: 'sandbox' } }] },
              {
                OR: [
                  { membership: { memberId: member.id } },
                  { ptEnrollment: { memberId: member.id } },
                ],
              },
            ],
          },
        }),
        tx.trainerCommission.count({ where: { session: { memberId: member.id } } }),
      ]);

      await tx.emailOutbox.deleteMany({
        where: {
          OR: [
            { userId: member.id },
            { to: { equals: member.email, mode: 'insensitive' } },
          ],
        },
      });
      // تفريغ أي بيانات شخصية اتسجلت في audit قديم (مثلًا تعديل تليفون)
      await tx.auditLog.updateMany({
        where: { entity: 'user', entityId: member.id },
        data: { before: Prisma.DbNull, after: Prisma.DbNull },
      });

      let result: 'DELETED' | 'ANONYMIZED';
      if (realPayments === 0 && commissions === 0) {
        // cascade: عضويات/PT/حضور/حجوزات/جلسات/توكنات/إشعارات
        await tx.user.delete({ where: { id: member.id } });
        result = 'DELETED';
      } else {
        await tx.session.deleteMany({ where: { userId: member.id } });
        await tx.passwordResetToken.deleteMany({ where: { userId: member.id } });
        await tx.notification.deleteMany({ where: { userId: member.id } });
        await tx.user.update({
          where: { id: member.id },
          data: {
            name: 'Deleted member',
            email: `deleted-${member.id}@removed.local`,
            phone: null,
            dateOfBirth: null,
            gender: null,
            assignedTrainerId: null,
            qrToken: crypto.randomUUID(),
            passwordHash: await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10),
            status: 'SUSPENDED',
          },
        });
        result = 'ANONYMIZED';
      }
      await audit(req.user!.id, 'MEMBER_PURGED', 'user', member.id, { mode: result }, tx);
      return result;
    });

    return res.json({ ok: true, memberId: member.id, mode });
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
    await audit(req.user!.id, 'TRAINER_AVAILABILITY_UPDATED', 'trainer', req.params.id);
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
  isFamily: z.boolean().default(false),
  maxFamilyMembers: z.number().int().positive().max(20).optional(),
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
    await audit(req.user!.id, 'PLAN_CREATED', 'membership_plan', plan.id);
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

export async function createMembershipFor(
  memberId: string,
  planId: string,
  createdById: string | null,
  options: { installmentCount?: number; familySize?: number } = {},
) {
  const plan = await prisma.membershipPlan.findUnique({ where: { id: planId } });
  if (!plan || !plan.isActive) throw notFound('Membership plan');
  const familySize = options.familySize ?? (plan.isFamily ? 1 : null);
  if (plan.isFamily) {
    if (plan.maxFamilyMembers && (familySize ?? 1) > plan.maxFamilyMembers) {
      throw conflict('FAMILY_SIZE_EXCEEDED', `This family plan covers up to ${plan.maxFamilyMembers} members`);
    }
  } else if (options.familySize && options.familySize > 1) {
    throw conflict('NOT_FAMILY_PLAN', 'This plan is not a family plan');
  }
  const installmentCount = options.installmentCount && options.installmentCount > 1
    ? options.installmentCount
    : null;
  const installmentAmount = installmentCount
    ? plan.price.div(installmentCount).toDecimalPlaces(2, Prisma.Decimal.ROUND_UP)
    : null;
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
      familySize,
      installmentCount,
      installmentAmount,
      createdById,
    },
    include: { plan: true },
  });
}

adminRouter.post(
  '/memberships',
  validate(z.object({
    memberId: uuid,
    planId: uuid,
    installmentCount: z.number().int().min(1).max(12).optional(),
    familySize: z.number().int().min(1).max(20).optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const membership = await createMembershipFor(req.body.memberId, req.body.planId, req.user!.id, {
      installmentCount: req.body.installmentCount,
      familySize: req.body.familySize,
    });
    await audit(req.user!.id, 'MEMBERSHIP_CREATED', 'membership', membership.id);
    return res.status(201).json({ data: membership });
  }),
);

adminRouter.get(
  '/memberships/expiring',
  asyncHandler(async (req, res) => {
    const days = Math.min(90, Math.max(1, Number(req.query.days) || 7));
    const rows = await expiringMemberships(days);
    return res.json({
      data: rows.map((m) => ({
        membershipId: m.id,
        memberId: m.memberId,
        memberName: m.member.name,
        email: m.member.email,
        phone: m.member.phone,
        planName: m.plan.name,
        endDate: m.endDate,
        endDateDisplay: m.endDateDisplay,
        daysLeft: m.daysLeft,
        whatsappUrl: m.whatsappUrl,
      })),
    });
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
    const balance = membership.priceSnapshot.minus(paid);
    return res.json({
      data: {
        ...membership,
        paidTotal: paid,
        balance,
        outstanding: balance.gt(0) ? balance : new Prisma.Decimal(0),
        startDateDisplay: formatDate(membership.startDate),
        endDateDisplay: formatDate(membership.endDate),
      },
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
    await audit(req.user!.id, 'MEMBERSHIP_RENEWED', 'membership', membership.id, { fromMembershipId: current.id });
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

// تجميد: العضوية النشطة بس. أيام التجميد المتفق عليها بتتخزن،
// وendDate بيتمدد بنفس العدد عند فك التجميد — العضو ما يخسرش أيام.
adminRouter.post(
  '/memberships/:id/freeze',
  validate(z.object({ days: z.number().int().min(1).max(365) }).strict()),
  asyncHandler(async (req, res) => {
    const current = await prisma.membership.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Membership');
    if (current.status !== 'ACTIVE') {
      throw conflict('MEMBERSHIP_NOT_ACTIVE', 'Only an active membership can be frozen');
    }
    const membership = await prisma.membership.update({
      where: { id: current.id },
      data: { status: 'FROZEN', frozenAt: new Date(), frozenDays: req.body.days },
    });
    await audit(req.user!.id, 'MEMBERSHIP_FROZEN', 'membership', membership.id, { days: req.body.days });
    await notify(current.memberId, 'MEMBERSHIP_FROZEN', 'Membership frozen',
      `Your membership is frozen for ${req.body.days} days. Your end date will move by the same number of days.`,
      'membership', membership.id);
    return res.json({ data: membership });
  }),
);

adminRouter.post(
  '/memberships/:id/unfreeze',
  asyncHandler(async (req, res) => {
    const current = await prisma.membership.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Membership');
    if (current.status !== 'FROZEN') {
      throw conflict('MEMBERSHIP_NOT_FROZEN', 'This membership is not frozen');
    }
    const membership = await prisma.membership.update({
      where: { id: current.id },
      data: {
        status: 'ACTIVE',
        endDate: new Date(current.endDate.getTime() + current.frozenDays * 86_400_000),
        frozenAt: null,
      },
    });
    await audit(req.user!.id, 'MEMBERSHIP_UNFROZEN', 'membership', membership.id, {
      extendedDays: current.frozenDays,
      newEndDate: formatDate(membership.endDate),
    });
    await notify(current.memberId, 'MEMBERSHIP_UNFROZEN', 'Membership active again',
      `Your membership is active again and now ends on ${formatDate(membership.endDate)}.`,
      'membership', membership.id);
    return res.json({ data: { ...membership, endDateDisplay: formatDate(membership.endDate) } });
  }),
);

// نقل عضوية لعضو تاني — سجل الدفعات بيتنقل معاها، والتاريخ محفوظ في الـaudit
adminRouter.post(
  '/memberships/:id/transfer',
  validate(z.object({ toMemberId: uuid }).strict()),
  asyncHandler(async (req, res) => {
    const current = await prisma.membership.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Membership');
    if (current.memberId === req.body.toMemberId) {
      throw conflict('SAME_MEMBER', 'Membership already belongs to this member');
    }
    const target = await prisma.user.findFirst({
      where: { id: req.body.toMemberId, role: 'MEMBER', status: 'ACTIVE' },
    });
    if (!target) throw notFound('Member');
    const membership = await prisma.membership.update({
      where: { id: current.id },
      data: { memberId: target.id },
      include: { plan: true, member: { select: { name: true, email: true } } },
    });
    await audit(req.user!.id, 'MEMBERSHIP_TRANSFERRED', 'membership', membership.id, {
      fromMemberId: current.memberId,
      toMemberId: target.id,
    });
    await notify(target.id, 'MEMBERSHIP_TRANSFERRED', 'Membership transferred to you',
      `A ${membership.plan.name} membership ending ${formatDate(membership.endDate)} is now yours.`,
      'membership', membership.id);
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
    await audit(req.user!.id, 'PT_PACKAGE_CREATED', 'pt_package', pkg.id);
    return res.status(201).json({ data: pkg });
  }),
);

adminRouter.patch(
  '/pt-packages/:id',
  validate(ptPackageSchema.partial()),
  asyncHandler(async (req, res) => {
    const pkg = await prisma.ptPackage.update({ where: { id: req.params.id }, data: req.body });
    await audit(req.user!.id, 'PT_PACKAGE_UPDATED', 'pt_package', pkg.id, req.body);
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
      await audit(req.user!.id, 'ATTENDANCE_CHECK_IN', 'attendance', attendance.id, { memberId: member.id });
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

// مسح QR عند الباب: لو فيه حضور مفتوح يبقى check-out، غير كده check-in
// بنفس قواعد الحضور اليدوي (عضوية نشطة، حساب مش موقوف، منع التكرار).
adminRouter.post(
  '/attendance/scan',
  validate(z.object({ qrToken: z.string().min(1) }).strict()),
  asyncHandler(async (req, res) => {
    const member = await prisma.user.findUnique({ where: { qrToken: req.body.qrToken } });
    if (!member || member.role !== 'MEMBER') throw notFound('Member');
    const open = await prisma.attendance.findFirst({
      where: { memberId: member.id, checkOutAt: null },
      orderBy: { checkInAt: 'desc' },
    });
    if (open) {
      const attendance = await prisma.attendance.update({
        where: { id: open.id },
        data: { checkOutAt: new Date() },
      });
      await audit(req.user!.id, 'ATTENDANCE_QR_CHECK_OUT', 'attendance', attendance.id, { memberId: member.id });
      return res.json({
        action: 'CHECKED_OUT',
        data: attendance,
        member: { id: member.id, name: member.name },
      });
    }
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
      });
      await audit(req.user!.id, 'ATTENDANCE_QR_CHECK_IN', 'attendance', attendance.id, { memberId: member.id });
      return res.status(201).json({
        action: 'CHECKED_IN',
        data: attendance,
        member: { id: member.id, name: member.name },
      });
    } catch (err) {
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
    await audit(req.user!.id, 'ATTENDANCE_CHECK_OUT', 'attendance', attendance.id, { memberId: attendance.memberId });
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
    await emailReceipt(payment.id);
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
        prisma.payment.aggregate({ where: { status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] } }, _sum: { amount: true } }),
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
    // تجميعات في الداتابيز بدل تحميل كل الدفعات + حلقة N+1 على العضويات
    // المفتوحة (كانت أبطأ endpoint: ~6 ثواني على الإنتاج). كل الاستعلامات
    // بتشتغل بالتوازي: 5 round trips بدل 1 + عدد العضويات المفتوحة.
    const paidWhere: Prisma.PaymentWhereInput = {
      paidAt: { gte: from, lte: to },
      status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    };
    const [grossAgg, refundAgg, openMemberships, paidByMembership, refundedByMembership] =
      await Promise.all([
        prisma.payment.aggregate({ where: paidWhere, _sum: { amount: true }, _count: true }),
        prisma.refund.aggregate({
          where: { payment: paidWhere },
          _sum: { amount: true },
        }),
        prisma.membership.findMany({
          where: { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'FROZEN'] } },
          select: { id: true, priceSnapshot: true },
        }),
        prisma.payment.groupBy({
          by: ['membershipId'],
          where: {
            membershipId: { not: null },
            status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
            membership: { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'FROZEN'] } },
          },
          _sum: { amount: true },
        }),
        prisma.refund.groupBy({
          by: ['paymentId'],
          where: {
            payment: {
              membershipId: { not: null },
              status: { in: ['COMPLETED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
              membership: { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'FROZEN'] } },
            },
          },
          _sum: { amount: true },
        }),
      ]);
    const gross = grossAgg._sum.amount ?? new Prisma.Decimal(0);
    const refunds = refundAgg._sum.amount ?? new Prisma.Decimal(0);

    // المستحقات = سعر كل عضوية مفتوحة − (مدفوعها − مسترجعاتها)،
    // بنفس منطق paidTotal بالضبط لكن من تجميعات جاهزة.
    const paidMap = new Map(
      paidByMembership.map((r) => [r.membershipId as string, r._sum.amount ?? new Prisma.Decimal(0)]),
    );
    // المسترجعات متجمعة بالدفعة؛ نربطها بالعضوية عن طريق دفعات العضويات المفتوحة
    let outstanding = new Prisma.Decimal(0);
    if (openMemberships.length > 0) {
      const refundByPayment = new Map(
        refundedByMembership.map((r) => [r.paymentId, r._sum.amount ?? new Prisma.Decimal(0)]),
      );
      const refundedMap = new Map<string, Prisma.Decimal>();
      if (refundByPayment.size > 0) {
        const refundedPayments = await prisma.payment.findMany({
          where: { id: { in: [...refundByPayment.keys()] } },
          select: { id: true, membershipId: true },
        });
        for (const p of refundedPayments) {
          if (!p.membershipId) continue;
          const prev = refundedMap.get(p.membershipId) ?? new Prisma.Decimal(0);
          refundedMap.set(p.membershipId, prev.plus(refundByPayment.get(p.id) ?? 0));
        }
      }
      for (const m of openMemberships) {
        const paid = (paidMap.get(m.id) ?? new Prisma.Decimal(0)).minus(
          refundedMap.get(m.id) ?? new Prisma.Decimal(0),
        );
        const balance = m.priceSnapshot.minus(paid);
        if (balance.gt(0)) outstanding = outstanding.plus(balance);
      }
    }
    return res.json({
      data: { gross, refunds, net: gross.minus(refunds), outstanding, payments: grossAgg._count },
    });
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
          // الحقول اللي التقرير بيحتاجها بس بدل صفوف العمولات كاملة
          commissions: {
            where: { status: 'PENDING' },
            select: { id: true, amount: true, status: true, createdAt: true },
          },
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
      lines.push([p.receiptNumber, formatDate(p.paidAt), `"${member}"`, p.amount.toString(), p.method, p.status].join(','));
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

// ---------- Group classes (admin CRUD) ----------
const classFields = z.object({
  name: z.string().min(2),
  trainerId: uuid,
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
  capacity: z.number().int().positive().max(500),
  location: z.string().optional(),
  isActive: z.boolean().default(true),
}).strict();
const classSchema = classFields.refine((d) => new Date(d.endsAt) > new Date(d.startsAt), {
  message: 'endsAt must be after startsAt',
});

adminRouter.get(
  '/classes',
  asyncHandler(async (_req, res) => {
    const classes = await prisma.groupClass.findMany({
      include: {
        trainer: { include: { user: { select: { name: true } } } },
        _count: { select: { bookings: true } },
      },
      orderBy: { startsAt: 'asc' },
    });
    // عدّادات كل الكلاسات في استعلام groupBy واحد بدل عدّادين لكل كلاس (2N)
    const counts = classes.length
      ? await prisma.classBooking.groupBy({
          by: ['classId', 'status'],
          where: { classId: { in: classes.map((c) => c.id) } },
          _count: true,
        })
      : [];
    const countMap = new Map<string, { booked: number; waitlisted: number }>();
    for (const row of counts) {
      const entry = countMap.get(row.classId) ?? { booked: 0, waitlisted: 0 };
      if (row.status === 'BOOKED' || row.status === 'ATTENDED') entry.booked += row._count;
      if (row.status === 'WAITLISTED') entry.waitlisted += row._count;
      countMap.set(row.classId, entry);
    }
    const data = classes.map((c) => ({
      ...c,
      trainerName: c.trainer.user.name,
      bookedCount: countMap.get(c.id)?.booked ?? 0,
      waitlistCount: countMap.get(c.id)?.waitlisted ?? 0,
    }));
    return res.json({ data });
  }),
);

adminRouter.post(
  '/classes',
  validate(classSchema),
  asyncHandler(async (req, res) => {
    const d = req.body as z.infer<typeof classSchema>;
    const trainer = await prisma.trainerProfile.findUnique({ where: { userId: d.trainerId } });
    if (!trainer) throw notFound('Trainer');
    const groupClass = await prisma.groupClass.create({
      data: { ...d, startsAt: new Date(d.startsAt), endsAt: new Date(d.endsAt) },
    });
    await audit(req.user!.id, 'CLASS_CREATED', 'group_class', groupClass.id);
    return res.status(201).json({ data: groupClass });
  }),
);

adminRouter.patch(
  '/classes/:id',
  validate(classFields.partial()),
  asyncHandler(async (req, res) => {
    const current = await prisma.groupClass.findUnique({ where: { id: req.params.id } });
    if (!current) throw notFound('Class');
    const startsAt = req.body.startsAt ? new Date(req.body.startsAt) : current.startsAt;
    const endsAt = req.body.endsAt ? new Date(req.body.endsAt) : current.endsAt;
    if (endsAt <= startsAt) throw conflict('INVALID_CLASS_TIME', 'endsAt must be after startsAt');
    if (req.body.capacity !== undefined) {
      const booked = await prisma.classBooking.count({
        where: { classId: current.id, status: { in: ['BOOKED', 'ATTENDED'] } },
      });
      if (req.body.capacity < booked) {
        throw conflict('CAPACITY_BELOW_BOOKINGS', 'Capacity cannot be below current bookings');
      }
    }
    const groupClass = await prisma.groupClass.update({
      where: { id: current.id },
      data: { ...req.body, startsAt, endsAt },
    });
    await audit(req.user!.id, 'CLASS_UPDATED', 'group_class', groupClass.id, req.body);
    return res.json({ data: groupClass });
  }),
);

adminRouter.delete(
  '/classes/:id',
  asyncHandler(async (req, res) => {
    // حذف ناعم: الحجوزات والتاريخ يفضلوا موجودين
    const groupClass = await prisma.groupClass.update({
      where: { id: req.params.id },
      data: { isActive: false },
    });
    await audit(req.user!.id, 'CLASS_DEACTIVATED', 'group_class', groupClass.id);
    return res.json({ data: groupClass });
  }),
);

adminRouter.get(
  '/classes/:id/bookings',
  asyncHandler(async (req, res) => {
    const groupClass = await prisma.groupClass.findUnique({ where: { id: req.params.id } });
    if (!groupClass) throw notFound('Class');
    const data = await prisma.classBooking.findMany({
      where: { classId: req.params.id },
      include: { member: { select: { id: true, name: true, email: true, phone: true } } },
      orderBy: [{ status: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    });
    return res.json({ data: { class: groupClass, bookings: data } });
  }),
);

// ---------- Renewal reminders & email outbox ----------
adminRouter.post(
  '/reminders/run',
  asyncHandler(async (req, res) => {
    const result = await runRenewalReminders();
    await audit(req.user!.id, 'REMINDERS_RUN', 'membership', null, {
      created: result.created,
      skipped: result.skipped,
    });
    return res.json({ data: result });
  }),
);

adminRouter.get(
  '/email-outbox',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    const [data, total] = await Promise.all([
      prisma.emailOutbox.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
      prisma.emailOutbox.count(),
    ]);
    return listResponse(res, data, total, page, pageSize);
  }),
);
