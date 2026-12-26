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
import { ptPackagePrice } from '../../lib/business';
import {
  createMembershipRecord,
  paidTotal,
  withEffectiveStatus,
} from '../../services/memberships';
import { assertTrainerCanAccept, bookSession, cancelSessionFree, listTrainerSlots, ptCreditSummaries } from '../../services/pt';
import {
  buildReceipt,
  emailReceipt,
  paymentInclude,
  recordManualPayment,
  withPaymentStatement,
} from '../../services/payments';
import { checkOutAttendance, manualCheckIn, scanQrAttendance } from '../../services/attendance';
import {
  closeDay,
  dashboardOverview,
  dayCloseSummary,
  parseReportRange,
  revenueReport,
} from '../../services/reports';
import { expiringMemberships, runRenewalReminders } from '../../services/reminders';
import { cairoDateString, cairoToday, formatDate, isValidDateString } from '../../lib/dates';

export const adminRouter = Router();
adminRouter.use(authenticate, authorize('ADMIN'));

const uuid = z.string().uuid();
const money = z.coerce.number().positive();
const paymentMethodSchema = z.enum(['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER']);
const nestedPaymentSchema = z.object({
  amount: money.optional(),
  method: paymentMethodSchema,
  description: z.string().trim().min(2).max(300).optional(),
}).strict();
type NestedPayment = z.infer<typeof nestedPaymentSchema>;

function idempotencyKeyFrom(req: { headers: Record<string, unknown> }) {
  const value = req.headers['idempotency-key'];
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 200) : null;
}

// إعادة إرسال بنفس المفتاح لازم تكون نفس الطلب فعلًا: خطة وطريقة ومبلغ
// (المبلغ المحذوف معناه سعر الخطة كامل). غير كده المفتاح اتعاد استخدامه.
function sameNestedPayment(
  existingPayment: { amount: Prisma.Decimal; method: string },
  membership: { planId: string; priceSnapshot: Prisma.Decimal },
  planId: string,
  payment: NestedPayment,
) {
  const expectedAmount = payment.amount === undefined
    ? membership.priceSnapshot
    : new Prisma.Decimal(payment.amount);
  return membership.planId === planId
    && existingPayment.method === payment.method
    && existingPayment.amount.equals(expectedAmount);
}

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
        // effectiveStatus من التواريخ — العرض ما يعتمدش على status
        // المخزنة لو تعارضت مع تاريخ الانتهاء.
        currentMembership: m.memberships[0] ? withEffectiveStatus(m.memberships[0]) : null,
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
    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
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


// استقبال في عملية واحدة: عضو + خطة + دفع + إيصال. أي فشل يرجّع الكل،
// وIdempotency-Key يخلي إعادة الإرسال ترجع نفس النتيجة من غير تكرار.
const memberIntakeSchema = z.object({
  member: createMemberSchema,
  planId: uuid,
  payment: nestedPaymentSchema,
  installmentCount: z.number().int().min(1).max(12).optional(),
  familySize: z.number().int().min(1).max(20).optional(),
}).strict();

adminRouter.post(
  '/members/with-membership',
  validate(memberIntakeSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof memberIntakeSchema>;
    const idempotencyKey = idempotencyKeyFrom(req);
    if (idempotencyKey) {
      const existingPayment = await prisma.payment.findUnique({
        where: { idempotencyKey },
        include: paymentInclude,
      });
      if (existingPayment) {
        const membership = existingPayment.membership;
        if (
          !membership
          || membership.member.email !== body.member.email.toLowerCase()
          || membership.member.name !== body.member.name
          || (body.member.phone !== undefined && membership.member.phone !== body.member.phone)
          || !sameNestedPayment(existingPayment, membership, body.planId, body.payment)
        ) {
          throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different intake');
        }
        const receipt = await buildReceipt(existingPayment.id);
        const member = await prisma.user.findUniqueOrThrow({ where: { id: membership.memberId } });
        return res.json({
          data: {
            member: publicUser(member),
            membership,
            payment: withPaymentStatement(existingPayment),
            receipt,
            idempotentReplay: true,
          },
        });
      }
    }
    const passwordHash = await bcrypt.hash(body.member.password, 10);
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email: body.member.email.toLowerCase() } });
      if (existing) throw conflict('EMAIL_TAKEN', 'An account with this email already exists');
      const member = await tx.user.create({
        data: {
          name: body.member.name,
          email: body.member.email.toLowerCase(),
          phone: body.member.phone,
          passwordHash,
          role: 'MEMBER',
        },
      });
      const membership = await createMembershipRecord(tx, member.id, body.planId, req.user!.id, {
        installmentCount: body.installmentCount,
        familySize: body.familySize,
      });
      const { payment } = await recordManualPayment(tx, {
        membershipId: membership.id,
        amount: body.payment.amount ?? membership.priceSnapshot,
        method: body.payment.method,
        purpose: 'MEMBERSHIP_PLAN',
        description: body.payment.description,
        idempotencyKey,
        createdById: req.user!.id,
      });
      const activated = await tx.membership.findUniqueOrThrow({
        where: { id: membership.id },
        include: { plan: true },
      });
      await audit(req.user!.id, 'MEMBER_CREATED', 'user', member.id, undefined, tx);
      await audit(req.user!.id, 'MEMBERSHIP_CREATED', 'membership', membership.id, {
        memberId: member.id, intake: true,
      }, tx);
      await audit(req.user!.id, 'PAYMENT_RECORDED', 'payment', payment.id, {
        amount: payment.amount.toString(), method: payment.method, purpose: payment.purpose,
      }, tx);
      const receipt = await buildReceipt(payment.id, tx);
      return { member, membership: activated, payment, receipt };
    });
    await emailReceipt(result.payment.id);
    return res.status(201).json({
      data: {
        member: publicUser(result.member),
        membership: result.membership,
        payment: withPaymentStatement(result.payment),
        receipt: result.receipt,
      },
    });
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
    const summaries = await ptCreditSummaries(member.ptEnrollments.map((e) => e.id));
    return res.json({
      data: {
        ...publicUser(member),
        memberships: member.memberships.map(withEffectiveStatus),
        ptEnrollments: member.ptEnrollments.map((e) => ({ ...e, ...summaries.get(e.id) })),
        attendance: member.attendance,
      },
    });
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
    const existing = await prisma.user.findFirst({
      where: { id: req.params.id, role: 'MEMBER' },
    });
    if (!existing) throw notFound('Member');
    const member = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id: existing.id }, data: req.body });
      if (req.body.status === 'SUSPENDED' && existing.status !== 'SUSPENDED') {
        await tx.session.deleteMany({ where: { userId: existing.id } });
      }
      await audit(req.user!.id, 'MEMBER_UPDATED', 'user', updated.id, req.body, tx);
      return updated;
    });
    return res.json({ data: publicUser(member) });
  }),
);

async function setMemberStatus(
  memberId: string,
  status: 'ACTIVE' | 'SUSPENDED',
  actorId: string,
) {
  const existing = await prisma.user.findFirst({ where: { id: memberId, role: 'MEMBER' } });
  if (!existing) throw notFound('Member');
  const alreadyInStatus = existing.status === status;
  const member = alreadyInStatus
    ? existing
    : await prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({ where: { id: existing.id }, data: { status } });
        if (status === 'SUSPENDED') {
          await tx.session.deleteMany({ where: { userId: existing.id } });
        }
        await audit(
          actorId,
          status === 'ACTIVE' ? 'MEMBER_REACTIVATED' : 'MEMBER_SUSPENDED',
          'user',
          existing.id,
          { previousStatus: existing.status, status },
          tx,
        );
        return updated;
      });
  return {
    member: publicUser(member),
    previousStatus: existing.status,
    status: member.status,
    alreadyActive: status === 'ACTIVE' && alreadyInStatus,
    alreadySuspended: status === 'SUSPENDED' && alreadyInStatus,
  };
}

adminRouter.post(
  '/members/:id/reactivate',
  asyncHandler(async (req, res) => {
    const result = await setMemberStatus(req.params.id, 'ACTIVE', req.user!.id);
    return res.json({ data: result.member, ...result });
  }),
);

adminRouter.post(
  '/members/:id/suspend',
  asyncHandler(async (req, res) => {
    const result = await setMemberStatus(req.params.id, 'SUSPENDED', req.user!.id);
    return res.json({ data: result.member, ...result });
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
    return listResponse(res, data.map(withEffectiveStatus), total, page, pageSize);
  }),
);

export async function createMembershipFor(
  memberId: string,
  planId: string,
  createdById: string | null,
  options: { installmentCount?: number; familySize?: number } = {},
) {
  return prisma.$transaction((tx) =>
    createMembershipRecord(tx, memberId, planId, createdById, options),
  );
}

adminRouter.post(
  '/memberships',
  validate(z.object({
    memberId: uuid,
    planId: uuid,
    installmentCount: z.number().int().min(1).max(12).optional(),
    familySize: z.number().int().min(1).max(20).optional(),
    payment: nestedPaymentSchema.optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const idempotencyKey = idempotencyKeyFrom(req);
    const result = await prisma.$transaction(async (tx) => {
      if (idempotencyKey && req.body.payment) {
        const existingPayment = await tx.payment.findUnique({
          where: { idempotencyKey }, include: paymentInclude,
        });
        if (existingPayment?.membership) {
          if (
            existingPayment.membership.memberId !== req.body.memberId
            || !sameNestedPayment(
              existingPayment, existingPayment.membership, req.body.planId, req.body.payment,
            )
          ) {
            throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different membership');
          }
          return {
            membership: existingPayment.membership,
            payment: existingPayment,
            receipt: await buildReceipt(existingPayment.id, tx),
            idempotentReplay: true,
          };
        }
        if (existingPayment) {
          throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different payment');
        }
      }
      const created = await createMembershipRecord(
        tx, req.body.memberId, req.body.planId, req.user!.id,
        { installmentCount: req.body.installmentCount, familySize: req.body.familySize },
      );
      await audit(req.user!.id, 'MEMBERSHIP_CREATED', 'membership', created.id, undefined, tx);
      if (!req.body.payment) return { membership: created, payment: null, receipt: null };
      const { payment } = await recordManualPayment(tx, {
        membershipId: created.id,
        amount: req.body.payment.amount ?? created.priceSnapshot,
        method: req.body.payment.method,
        purpose: 'MEMBERSHIP_PLAN',
        description: req.body.payment.description,
        idempotencyKey,
        createdById: req.user!.id,
      });
      await audit(req.user!.id, 'PAYMENT_RECORDED', 'payment', payment.id, {
        amount: payment.amount.toString(), method: payment.method, purpose: payment.purpose,
      }, tx);
      const membership = await tx.membership.findUniqueOrThrow({
        where: { id: created.id }, include: { plan: true },
      });
      return { membership, payment, receipt: await buildReceipt(payment.id, tx) };
    });
    if (result.payment && !('idempotentReplay' in result && result.idempotentReplay)) {
      await emailReceipt(result.payment.id);
    }
    return res.status(201).json({
      data: {
        ...result.membership,
        payment: result.payment ? withPaymentStatement(result.payment) : null,
        receipt: result.receipt,
      },
    });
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
        ...withEffectiveStatus(membership),
        paidTotal: paid,
        balance,
        outstanding: balance.gt(0) ? balance : new Prisma.Decimal(0),
        startDateDisplay: formatDate(membership.startDate),
        endDateDisplay: formatDate(membership.endDate),
      },
    });
  }),
);

const renewSchema = z.object({
  planId: uuid,
  payment: nestedPaymentSchema.optional(),
  installmentCount: z.number().int().min(1).max(12).optional(),
  familySize: z.number().int().min(1).max(20).optional(),
}).strict();

async function renewMembershipWithOptionalPayment(input: {
  currentMembershipId?: string;
  memberId?: string;
  planId: string;
  payment?: NestedPayment;
  installmentCount?: number;
  familySize?: number;
  actorId: string;
  idempotencyKey: string | null;
}) {
  const result = await prisma.$transaction(async (tx) => {
    if (input.idempotencyKey && input.payment) {
      const existingPayment = await tx.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey }, include: paymentInclude,
      });
      if (existingPayment?.membership) {
        const sameMember = input.memberId
          ? existingPayment.membership.memberId === input.memberId
          : true;
        if (
          !sameMember
          || existingPayment.purpose !== 'MEMBERSHIP_RENEWAL'
          || !sameNestedPayment(
            existingPayment, existingPayment.membership, input.planId, input.payment,
          )
        ) {
          throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different renewal');
        }
        if (input.currentMembershipId) {
          const renewalAudit = await tx.auditLog.findFirst({
            where: {
              action: 'MEMBERSHIP_RENEWED',
              entity: 'membership',
              entityId: existingPayment.membership.id,
            },
          });
          const fromId = (renewalAudit?.after as { fromMembershipId?: string } | null)
            ?.fromMembershipId;
          if (fromId && fromId !== input.currentMembershipId) {
            throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different renewal');
          }
        }
        return {
          membership: existingPayment.membership,
          payment: existingPayment,
          receipt: await buildReceipt(existingPayment.id, tx),
          idempotentReplay: true,
        };
      }
      if (existingPayment) {
        throw conflict('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was already used for a different payment');
      }
    }
    let memberId = input.memberId;
    let fromMembershipId: string | null = input.currentMembershipId ?? null;
    if (input.currentMembershipId) {
      const current = await tx.membership.findUnique({ where: { id: input.currentMembershipId } });
      if (!current) throw notFound('Membership');
      memberId = current.memberId;
    } else if (memberId) {
      const member = await tx.user.findFirst({ where: { id: memberId, role: 'MEMBER' } });
      if (!member) throw notFound('Member');
      const latest = await tx.membership.findFirst({
        where: { memberId }, orderBy: [{ endDate: 'desc' }, { createdAt: 'desc' }],
      });
      fromMembershipId = latest?.id ?? null;
    }
    if (!memberId) throw notFound('Member');
    const created = await createMembershipRecord(tx, memberId, input.planId, input.actorId, {
      installmentCount: input.installmentCount,
      familySize: input.familySize,
    });
    await audit(input.actorId, 'MEMBERSHIP_RENEWED', 'membership', created.id, {
      fromMembershipId,
    }, tx);
    if (!input.payment) return { membership: created, payment: null, receipt: null };
    const { payment } = await recordManualPayment(tx, {
      membershipId: created.id,
      amount: input.payment.amount ?? created.priceSnapshot,
      method: input.payment.method,
      purpose: 'MEMBERSHIP_RENEWAL',
      description: input.payment.description,
      idempotencyKey: input.idempotencyKey,
      createdById: input.actorId,
    });
    await audit(input.actorId, 'PAYMENT_RECORDED', 'payment', payment.id, {
      amount: payment.amount.toString(), method: payment.method, purpose: payment.purpose,
    }, tx);
    const membership = await tx.membership.findUniqueOrThrow({
      where: { id: created.id }, include: { plan: true },
    });
    return { membership, payment, receipt: await buildReceipt(payment.id, tx) };
  });
  if (result.payment && !('idempotentReplay' in result && result.idempotentReplay)) {
    await emailReceipt(result.payment.id);
  }
  return {
    ...result.membership,
    payment: result.payment ? withPaymentStatement(result.payment) : null,
    receipt: result.receipt,
  };
}

adminRouter.post(
  '/memberships/:id/renew',
  validate(renewSchema),
  asyncHandler(async (req, res) => {
    const data = await renewMembershipWithOptionalPayment({
      currentMembershipId: req.params.id,
      planId: req.body.planId,
      payment: req.body.payment,
      installmentCount: req.body.installmentCount,
      familySize: req.body.familySize,
      actorId: req.user!.id,
      idempotencyKey: idempotencyKeyFrom(req),
    });
    return res.status(201).json({ data });
  }),
);

// تجديد من شاشة العضو مباشرة: خطة + دفع + إيصال في طلب واحد.
adminRouter.post(
  '/members/:id/renew',
  validate(renewSchema),
  asyncHandler(async (req, res) => {
    const data = await renewMembershipWithOptionalPayment({
      memberId: req.params.id,
      planId: req.body.planId,
      payment: req.body.payment,
      installmentCount: req.body.installmentCount,
      familySize: req.body.familySize,
      actorId: req.user!.id,
      idempotencyKey: idempotencyKeyFrom(req),
    });
    return res.status(201).json({ data });
  }),
);

// إعادة تفعيل عضوية موقوفة/مجمدة. المنتهية لا ترجع إلا بتجديد ودفع.
adminRouter.post(
  '/memberships/:id/reactivate',
  asyncHandler(async (req, res) => {
    const current = await prisma.membership.findUnique({
      where: { id: req.params.id }, include: { member: true, plan: true },
    });
    if (!current) throw notFound('Membership');
    if (current.member.status !== 'ACTIVE') {
      throw new ApiError(403, 'MEMBER_SUSPENDED', 'Reactivate the member account first', {
        member: { id: current.member.id, name: current.member.name, status: current.member.status },
      });
    }
    if (current.status === 'ACTIVE' && current.endDate.getTime() >= cairoToday().getTime()) {
      return res.json({ data: current, alreadyActive: true });
    }
    // ACTIVE/SUSPENDED منتهية بالتاريخ ما ترجعش بتفعيل: لازم تجديد ودفع.
    // المجمدة بنحسب نهايتها بعد تمديد أيام التجميد الأول.
    const effectiveEnd = current.status === 'FROZEN'
      ? new Date(current.endDate.getTime() + current.frozenDays * 86_400_000)
      : current.endDate;
    if (
      current.status === 'EXPIRED'
      || (['ACTIVE', 'SUSPENDED', 'FROZEN'].includes(current.status)
        && effectiveEnd.getTime() < cairoToday().getTime())
    ) {
      throw conflict('MEMBERSHIP_EXPIRED', 'An expired membership must be renewed with payment', {
        member: { id: current.member.id, name: current.member.name },
      });
    }
    if (current.status === 'PENDING_PAYMENT') {
      throw conflict('MEMBERSHIP_NOT_PAID', 'This membership is waiting for payment', {
        member: { id: current.member.id, name: current.member.name },
      });
    }
    if (current.status === 'CANCELLED') {
      throw conflict('MEMBERSHIP_CANCELLED', 'A cancelled membership cannot be reactivated', {
        member: { id: current.member.id, name: current.member.name },
      });
    }
    const updated = await prisma.membership.updateMany({
      where: { id: current.id, status: current.status },
      data: { status: 'ACTIVE', endDate: effectiveEnd, frozenAt: null },
    });
    if (updated.count === 0) {
      throw conflict('MEMBERSHIP_STATUS_CHANGED', 'This membership status changed; reload and retry');
    }
    const membership = await prisma.membership.findUniqueOrThrow({
      where: { id: current.id },
      include: { plan: true },
    });
    await audit(req.user!.id, 'MEMBERSHIP_REACTIVATED', 'membership', membership.id, {
      previousStatus: current.status,
    });
    await notify(current.memberId, 'MEMBERSHIP_REACTIVATED', 'Membership active again',
      `Your ${membership.plan.name} membership is active again.`, 'membership', membership.id);
    return res.json({ data: membership, previousStatus: current.status });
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
    const summaries = await ptCreditSummaries(data.map((e) => e.id));
    return listResponse(
      res,
      data.map((e) => ({ ...e, ...summaries.get(e.id) })),
      total,
      page,
      pageSize,
    );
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
    const summary = (await ptCreditSummaries([enrollment.id])).get(enrollment.id);
    return res.json({ data: { ...enrollment, ...summary } });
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


adminRouter.get(
  '/pt/trainers/:trainerId/slots',
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    const durationMinutes = req.query.durationMinutes === undefined
      ? undefined : Number(req.query.durationMinutes);
    const memberId = typeof req.query.memberId === 'string' ? req.query.memberId : undefined;
    let enrollmentDuration: number | undefined;
    if (typeof req.query.enrollmentId === 'string') {
      if (!uuid.safeParse(req.query.enrollmentId).success) throw notFound('PT enrollment');
      const enrollment = await prisma.ptEnrollment.findUnique({
        where: { id: req.query.enrollmentId }, include: { package: true },
      });
      if (!enrollment) throw notFound('PT enrollment');
      if (enrollment.trainerId !== req.params.trainerId) {
        throw conflict('PT_TRAINER_MISMATCH', 'This enrollment belongs to a different trainer');
      }
      enrollmentDuration = enrollment.package.durationMinutes;
    }
    const result = await listTrainerSlots({
      trainerId: req.params.trainerId,
      date,
      durationMinutes: durationMinutes ?? enrollmentDuration,
      memberId,
      availableOnly: req.query.availableOnly === 'true',
    });
    return res.json({ ...result, data: result.slots });
  }),
);

adminRouter.post(
  '/pt-sessions',
  validate(z.object({
    memberId: uuid,
    enrollmentId: uuid,
    startAt: z.string().datetime(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const session = await bookSession(
      req.body.memberId, req.body.enrollmentId, new Date(req.body.startAt),
    );
    await audit(req.user!.id, 'PT_SESSION_BOOKED_BY_ADMIN', 'pt_session', session.id, {
      memberId: req.body.memberId,
    });
    return res.status(201).json({ data: session });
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
    const result = await manualCheckIn(req.body.memberId, req.user!.id);
    return res.status(201).json(result);
  }),
);

// مسح QR عند الباب: AUTO لا يقلب خروجًا في مسحة مكررة سريعة؛ الخروج
// الصريح direction=CHECK_OUT أو confirmCheckOut=true. الرد دايمًا فيه
// اسم العضو والاتجاه، والرفض له كود مميز وتفاصيل للفرونت.
adminRouter.post(
  '/attendance/scan',
  validate(z.object({
    qrToken: z.string().min(1),
    direction: z.enum(['AUTO', 'CHECK_IN', 'CHECK_OUT']).optional(),
    confirmCheckOut: z.boolean().optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const result = await scanQrAttendance({
      qrToken: req.body.qrToken,
      recordedById: req.user!.id,
      direction: req.body.direction,
      confirmCheckOut: req.body.confirmCheckOut,
    });
    return res.status(result.action === 'CHECKED_IN' ? 201 : 200).json(result);
  }),
);

adminRouter.post(
  '/attendance/:id/check-out',
  asyncHandler(async (req, res) => {
    const result = await checkOutAttendance(req.params.id, req.user!.id);
    return res.json(result);
  }),
);

// ---------- Money ----------
const paymentSchema = z.object({
  membershipId: uuid.optional(),
  ptEnrollmentId: uuid.optional(),
  amount: money,
  method: paymentMethodSchema,
  purpose: z.enum(['MEMBERSHIP_PLAN', 'MEMBERSHIP_RENEWAL', 'PT_PACKAGE']).optional(),
  description: z.string().trim().min(2).max(300).optional(),
}).strict().refine((d) => Boolean(d.membershipId) !== Boolean(d.ptEnrollmentId), {
  message: 'Payment must link to exactly one of membership or PT enrollment',
});

adminRouter.get(
  '/payments',
  asyncHandler(async (req, res) => {
    const { page, pageSize, skip, take } = parsePagination(req);
    if (
      typeof req.query.method === 'string'
      && !['CASH', 'CARD_POS', 'INSTAPAY', 'BANK_TRANSFER', 'ONLINE'].includes(req.query.method)
    ) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid payment method filter');
    if (
      typeof req.query.purpose === 'string'
      && !['MEMBERSHIP_PLAN', 'MEMBERSHIP_RENEWAL', 'PT_PACKAGE'].includes(req.query.purpose)
    ) throw new ApiError(422, 'VALIDATION_ERROR', 'Invalid payment purpose filter');
    for (const key of ['planId', 'trainerId', 'memberId'] as const) {
      if (typeof req.query[key] === 'string' && !uuid.safeParse(req.query[key]).success) {
        throw new ApiError(422, 'VALIDATION_ERROR', `Invalid ${key} filter`);
      }
    }
    const where: Prisma.PaymentWhereInput = {
      ...(typeof req.query.method === 'string'
        ? { method: req.query.method as Prisma.EnumPaymentMethodFilter['equals'] } : {}),
      ...(typeof req.query.purpose === 'string'
        ? { purpose: req.query.purpose as Prisma.EnumPaymentPurposeNullableFilter['equals'] } : {}),
      ...(typeof req.query.planId === 'string'
        ? { membership: { planId: req.query.planId } } : {}),
      ...(typeof req.query.trainerId === 'string'
        ? { ptEnrollment: { trainerId: req.query.trainerId } } : {}),
      ...(typeof req.query.memberId === 'string'
        ? {
            OR: [
              { membership: { memberId: req.query.memberId } },
              { ptEnrollment: { memberId: req.query.memberId } },
            ],
          }
        : {}),
    };
    if (typeof req.query.from === 'string' || typeof req.query.to === 'string') {
      const range = parseReportRange(req.query);
      where.paidAt = { gte: range.from, lte: range.to };
    }
    const [rows, total] = await Promise.all([
      prisma.payment.findMany({
        where, skip, take,
        orderBy: { paidAt: 'desc' },
        include: paymentInclude,
      }),
      prisma.payment.count({ where }),
    ]);
    return listResponse(res, rows.map(withPaymentStatement), total, page, pageSize);
  }),
);

adminRouter.post(
  '/payments',
  validate(paymentSchema),
  asyncHandler(async (req, res) => {
    const d = req.body as z.infer<typeof paymentSchema>;
    const { payment, idempotentReplay } = await prisma.$transaction((tx) =>
      recordManualPayment(tx, {
        ...d,
        idempotencyKey: idempotencyKeyFrom(req),
        createdById: req.user!.id,
      }),
    );
    if (!idempotentReplay) {
      await audit(req.user!.id, 'PAYMENT_RECORDED', 'payment', payment.id, {
        amount: d.amount, method: d.method, purpose: payment.purpose,
      });
      await emailReceipt(payment.id);
    }
    const receipt = await buildReceipt(payment.id);
    return res.status(idempotentReplay ? 200 : 201).json({
      data: withPaymentStatement(payment),
      receipt,
      idempotentReplay,
    });
  }),
);

adminRouter.get(
  '/payments/:id/receipt',
  asyncHandler(async (req, res) => {
    const receipt = await buildReceipt(req.params.id);
    return res.json({ data: receipt });
  }),
);

adminRouter.post(
  '/payments/:id/refunds',
  validate(z.object({ amount: money, reason: z.string().min(2) }).strict()),
  asyncHandler(async (req, res) => {
    if (!uuid.safeParse(req.params.id).success) throw notFound('Payment');
    const refund = await prisma.$transaction(async (tx) => {
      // قفل الدفعة: استرجاعين متزامنين ما يعدّوش مبلغها.
      await tx.$queryRaw`SELECT id FROM payments WHERE id = ${req.params.id}::uuid FOR UPDATE`;
      const payment = await tx.payment.findUnique({
        where: { id: req.params.id },
        include: { refunds: true },
      });
      if (!payment) throw notFound('Payment');
      if (!['COMPLETED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
        throw conflict(
          'PAYMENT_NOT_REFUNDABLE',
          'Only a completed payment can be refunded',
        );
      }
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
  asyncHandler(async (_req, res) => res.json({ data: await dashboardOverview() })),
);

// Alias صريح لداشبورد الاستقبال: كاش اليوم + مين جوه + KPIs.
adminRouter.get(
  '/dashboard',
  asyncHandler(async (_req, res) => res.json({ data: await dashboardOverview() })),
);

adminRouter.get(
  '/reports/revenue',
  asyncHandler(async (req, res) => {
    const { from, to } = parseReportRange(req.query);
    return res.json({ data: await revenueReport(from, to) });
  }),
);

// تقفيل يوم: GET معاينة بتاريخ القاهرة، POST حفظ Snapshot مرة واحدة.
adminRouter.get(
  '/reports/day-close',
  asyncHandler(async (req, res) => {
    const date = typeof req.query.date === 'string' ? req.query.date : cairoDateString();
    if (!isValidDateString(date)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'Query param date must be a valid YYYY-MM-DD date');
    }
    let openingCash: Prisma.Decimal;
    try {
      openingCash = req.query.openingCash === undefined
        ? new Prisma.Decimal(0)
        : new Prisma.Decimal(String(req.query.openingCash));
    } catch {
      throw new ApiError(422, 'VALIDATION_ERROR', 'openingCash must be zero or positive');
    }
    if (!openingCash.isFinite() || openingCash.lt(0)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'openingCash must be zero or positive');
    }
    return res.json({ data: await dayCloseSummary(date, openingCash) });
  }),
);

adminRouter.post(
  '/reports/day-close',
  validate(z.object({
    date: z.string().optional(),
    openingCash: z.coerce.number().min(0).default(0),
    countedCash: z.coerce.number().min(0).optional(),
    note: z.string().trim().max(500).optional(),
  }).strict()),
  asyncHandler(async (req, res) => {
    const date = req.body.date ?? cairoDateString();
    if (!isValidDateString(date)) {
      throw new ApiError(422, 'VALIDATION_ERROR', 'date must be a valid YYYY-MM-DD date');
    }
    const data = await closeDay({
      date,
      openingCash: req.body.openingCash,
      countedCash: req.body.countedCash,
      note: req.body.note,
      closedById: req.user!.id,
    });
    return res.status(201).json({ data });
  }),
);

for (const area of ['memberships', 'attendance', 'pt', 'trainers'] as const) {
  adminRouter.get(
    `/reports/${area}`,
    asyncHandler(async (req, res) => {
      const { from, to } = parseReportRange(req.query);
      if (area === 'memberships') {
        const [byStatus, byPlanRows, plans] = await Promise.all([
          prisma.membership.groupBy({ by: ['status'], _count: true }),
          prisma.membership.groupBy({
            by: ['planId', 'status'],
            where: { createdAt: { gte: from, lte: to } },
            _count: true,
          }),
          prisma.membershipPlan.findMany({ select: { id: true, name: true } }),
        ]);
        const planNames = new Map(plans.map((plan) => [plan.id, plan.name]));
        return res.json({
          data: {
            from, to, byStatus,
            byPlan: byPlanRows.map((row) => ({
              planId: row.planId,
              planName: planNames.get(row.planId) ?? 'Membership plan',
              status: row.status,
              count: row._count,
            })),
          },
        });
      }
      if (area === 'attendance') {
        const [total, currentlyIn, checkIns, checkOuts] = await Promise.all([
          prisma.attendance.count(),
          prisma.attendance.count({ where: { checkOutAt: null } }),
          prisma.attendance.count({ where: { checkInAt: { gte: from, lte: to } } }),
          prisma.attendance.count({ where: { checkOutAt: { gte: from, lte: to } } }),
        ]);
        return res.json({ data: { from, to, total, currentlyIn, checkIns, checkOuts } });
      }
      if (area === 'pt') {
        const [byStatus, enrollments, revenue] = await Promise.all([
          prisma.ptSession.groupBy({
            by: ['status'],
            where: { startAt: { gte: from, lte: to } },
            _count: true,
          }),
          prisma.ptEnrollment.count({ where: { status: 'ACTIVE' } }),
          revenueReport(from, to),
        ]);
        return res.json({
          data: {
            from, to,
            sessionsByStatus: byStatus,
            activeEnrollments: enrollments,
            byTrainer: revenue.byTrainer,
            byPackage: revenue.byPackage,
          },
        });
      }
      const [trainers, revenue] = await Promise.all([
        prisma.trainerProfile.findMany({
          include: {
            user: { select: { name: true } },
            commissions: {
              where: { status: 'PENDING' },
              select: { id: true, amount: true, status: true, createdAt: true },
            },
            _count: { select: { ptEnrollments: true, ptSessions: true } },
          },
        }),
        revenueReport(from, to),
      ]);
      return res.json({ data: { from, to, trainers, byTrainer: revenue.byTrainer } });
    }),
  );
}

adminRouter.get(
  '/reports/export.csv',
  asyncHandler(async (req, res) => {
    const { from, to } = parseReportRange(req.query);
    const payments = await prisma.payment.findMany({
      where: { paidAt: { gte: from, lte: to } },
      orderBy: { paidAt: 'desc' },
      include: paymentInclude,
    });
    const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const lines = [[
      'receipt_number', 'paid_at', 'member', 'purpose', 'statement',
      'plan', 'pt_package', 'trainer', 'amount', 'method', 'status',
    ].join(',')];
    for (const payment of payments) {
      const enriched = withPaymentStatement(payment);
      lines.push([
        payment.receiptNumber,
        formatDate(payment.paidAt),
        csvCell(enriched.statement.memberName),
        enriched.statement.purpose,
        csvCell(enriched.statement.label),
        csvCell(enriched.statement.planName),
        csvCell(enriched.statement.packageName),
        csvCell(enriched.statement.trainerName),
        payment.amount.toString(),
        payment.method,
        payment.status,
      ].join(','));
    }
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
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
