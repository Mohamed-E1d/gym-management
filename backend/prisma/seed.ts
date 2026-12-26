import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

// بيانات تجريبية (docs/PRD.md §8): أدمن + 3 مدربين + 15 عضو،
// باقات 500/1300/2400، باقات PT ‏4/8/12، وحساب demo لكل دور.
// كلمات السر مش مكتوبة في الكود ولا الـREADME (الريبو عام): الأدمن
// من ADMIN_PASSWORD وحسابات العرض (مدرب/عضو) من DEMO_PASSWORD،
// ولازم يكونوا مختلفين. إعادة تشغيل الـseed بتلف كلمات سر حسابات
// الـdemo دي وبتقفل جلساتها القديمة، فهي طريقة تدوير كلمة السر.
const prisma = new PrismaClient();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? '';

if (ADMIN_PASSWORD.length < 12 || DEMO_PASSWORD.length < 12) {
  throw new Error(
    'Set ADMIN_PASSWORD and DEMO_PASSWORD (12+ characters each) before seeding; ' +
      'demo passwords are not stored in the repository.',
  );
}
if (ADMIN_PASSWORD === DEMO_PASSWORD) {
  throw new Error('ADMIN_PASSWORD must differ from DEMO_PASSWORD.');
}

async function upsertUser(
  name: string,
  email: string,
  role: 'ADMIN' | 'TRAINER' | 'MEMBER',
  phone?: string,
) {
  const passwordHash = await bcrypt.hash(
    role === 'ADMIN' ? ADMIN_PASSWORD : DEMO_PASSWORD,
    10,
  );
  const user = await prisma.user.upsert({
    where: { email },
    update: { passwordHash },
    create: {
      name,
      email,
      phone,
      role,
      passwordHash,
    },
  });
  // تدوير كلمة السر يقفل أي جلسة قديمة للحساب ده
  await prisma.session.deleteMany({ where: { userId: user.id } });
  return user;
}

async function main() {
  await prisma.gymSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, gymName: 'IRON HOUSE', defaultCommissionRate: 40, cancellationWindowHours: 12 },
  });

  const plans = [
    { name: '1 Month', price: 500, durationDays: 30 },
    { name: '3 Months', price: 1300, durationDays: 90 },
    { name: '6 Months', price: 2400, durationDays: 180 },
    { name: 'Family — 1 Month', price: 900, durationDays: 30, isFamily: true, maxFamilyMembers: 4 },
  ];
  const planRows = [];
  for (const plan of plans) {
    const existing = await prisma.membershipPlan.findFirst({ where: { name: plan.name } });
    planRows.push(existing ?? (await prisma.membershipPlan.create({ data: plan })));
  }

  const packages = [
    { name: 'PT Starter — 4 sessions', sessionCount: 4, validityDays: 30, discountPercent: 0 },
    { name: 'PT Progress — 8 sessions', sessionCount: 8, validityDays: 60, discountPercent: 10 },
    { name: 'PT Transform — 12 sessions', sessionCount: 12, validityDays: 90, discountPercent: 15 },
  ];
  const packageRows = [];
  for (const pkg of packages) {
    const existing = await prisma.ptPackage.findFirst({ where: { name: pkg.name } });
    packageRows.push(existing ?? (await prisma.ptPackage.create({ data: pkg })));
  }

  const admin = await upsertUser('Gym Admin', 'admin@ironhouse.local', 'ADMIN');

  const trainerData = [
    { name: 'Karim Adel', email: 'trainer@ironhouse.local', specialization: 'Strength & Conditioning', experienceYears: 8, sessionPrice: 300 },
    { name: 'Sara Nabil', email: 'sara@ironhouse.local', specialization: 'Weight Loss & Mobility', experienceYears: 6, sessionPrice: 250 },
    { name: 'Omar Fathy', email: 'omar@ironhouse.local', specialization: 'Bodybuilding', experienceYears: 10, sessionPrice: 350 },
  ];
  const trainers = [];
  for (const t of trainerData) {
    const user = await upsertUser(t.name, t.email, 'TRAINER');
    const profile = await prisma.trainerProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        specialization: t.specialization,
        experienceYears: t.experienceYears,
        certifications: 'Certified Personal Trainer',
        bio: `${t.name} — ${t.specialization} coach at IRON HOUSE.`,
        sessionPrice: t.sessionPrice,
        maxActiveClients: 20,
        commissionRate: 40,
      },
    });
    trainers.push(profile);
    const windows = await prisma.trainerAvailability.count({ where: { trainerId: user.id } });
    if (windows === 0) {
      // السبت–الخميس 10 صباحًا – 10 مساءً بتوقيت القاهرة
      await prisma.trainerAvailability.createMany({
        data: [0, 1, 2, 3, 4, 6].map((weekday) => ({
          trainerId: user.id,
          weekday,
          startTime: '10:00',
          endTime: '22:00',
        })),
      });
    }
  }

  const members = [];
  for (let i = 1; i <= 15; i += 1) {
    const email = i === 1 ? 'member@ironhouse.local' : `member${i}@ironhouse.local`;
    members.push(
      await upsertUser(`Demo Member ${i}`, email, 'MEMBER', `010000000${String(i).padStart(2, '0')}`),
    );
  }

  // كلاسات جماعية قادمة — واحدة بسعة صغيرة (2) مليانة + قائمة انتظار،
  // عشان الـwaitlist والترقية يبانوا في الديـمو على طول
  if ((await prisma.groupClass.count()) === 0) {
    const dayMs = 86_400_000;
    const small = await prisma.groupClass.create({
      data: {
        name: 'Sunrise HIIT',
        trainerId: trainers[0].userId,
        startsAt: new Date(Date.now() + 1 * dayMs),
        endsAt: new Date(Date.now() + 1 * dayMs + 3_600_000),
        capacity: 2,
        location: 'Studio A',
      },
    });
    await prisma.classBooking.createMany({
      data: [
        { classId: small.id, memberId: members[1].id, status: 'BOOKED' },
        { classId: small.id, memberId: members[2].id, status: 'BOOKED' },
        { classId: small.id, memberId: members[3].id, status: 'WAITLISTED', position: 1 },
      ],
    });
    await prisma.groupClass.createMany({
      data: [
        {
          name: 'Strength Foundations',
          trainerId: trainers[1].userId,
          startsAt: new Date(Date.now() + 2 * dayMs),
          endsAt: new Date(Date.now() + 2 * dayMs + 3_600_000),
          capacity: 12,
          location: 'Main floor',
        },
        {
          name: 'Mobility & Core',
          trainerId: trainers[2].userId,
          startsAt: new Date(Date.now() + 3 * dayMs),
          endsAt: new Date(Date.now() + 3 * dayMs + 3_600_000),
          capacity: 10,
          location: 'Studio B',
        },
      ],
    });
  }

  // بيانات تشغيلية مرة واحدة بس (لو الـseed اتشغل تاني ما يكررش)
  if ((await prisma.membership.count()) > 0) {
    console.log('Seed already present — demo accounts ready.');
    return;
  }

  const now = new Date();
  const day = 86_400_000;
  let receipt = 1000;
  const nextReceipt = () => `IRH-SEED-${(receipt += 1)}`;

  for (let i = 0; i < members.length; i += 1) {
    const member = members[i];
    const plan = planRows[i % planRows.length];
    const expired = i >= 12; // آخر 3 أعضاء اشتراكاتهم منتهية
    const expiringSoon = i === 4; // عضو بينتهي بعد 3 أيام — لتنبيهات التجديد
    const onInstallments = i === 5; // عضو بالتقسيط: دفع قسط واحد ولسه عليه مستحقات
    // المنتهي لازم ينتهي في الماضي مهما كانت مدة خطته: البداية قبل
    // مدة الخطة + 10 أيام (قبل كده Demo Member 15 خطته 180 يوم وبدأ
    // من 100 يوم فانتهاؤه كان بعد 78 يوم وهو مخزن EXPIRED).
    let start = new Date(
      now.getTime() - (expired ? plan.durationDays + 10 : 10) * day,
    );
    let end = new Date(start.getTime() + (plan.durationDays - 1) * day);
    if (expiringSoon) {
      end = new Date(now.getTime() + 3 * day);
      start = new Date(end.getTime() - (plan.durationDays - 1) * day);
    }
    const installmentAmount = Math.ceil((Number(plan.price) / 3) * 100) / 100;
    const membership = await prisma.membership.create({
      data: {
        memberId: member.id,
        planId: plan.id,
        startDate: start,
        endDate: end,
        status: expired ? 'EXPIRED' : 'ACTIVE',
        priceSnapshot: plan.price,
        installmentCount: onInstallments ? 3 : null,
        installmentAmount: onInstallments ? installmentAmount : null,
        createdById: admin.id,
      },
    });
    await prisma.payment.create({
      data: {
        membershipId: membership.id,
        amount: onInstallments ? installmentAmount : plan.price,
        method: i % 2 === 0 ? 'CASH' : 'INSTAPAY',
        receiptNumber: nextReceipt(),
        createdById: admin.id,
        paidAt: start,
      },
    });
    if (!expired && i < 5) {
      await prisma.attendance.create({
        data: {
          memberId: member.id,
          checkInAt: new Date(now.getTime() - 2 * 3_600_000),
          checkOutAt: i < 3 ? new Date(now.getTime() - 3_600_000) : null,
          recordedById: admin.id,
        },
      });
    }
  }

  // عضو الـdemo معاه باقة PT نشطة مع أول مدرب
  const demoMember = members[0];
  const trainer = trainers[0];
  const pkg = packageRows[1]; // 8 sessions, 10% discount
  const totalPrice = Number(trainer.sessionPrice) * pkg.sessionCount * 0.9;
  const enrollment = await prisma.ptEnrollment.create({
    data: {
      memberId: demoMember.id,
      trainerId: trainer.userId,
      packageId: pkg.id,
      purchasedSessions: pkg.sessionCount,
      sessionPriceSnapshot: trainer.sessionPrice,
      discountSnapshot: pkg.discountPercent,
      commissionRateSnapshot: trainer.commissionRate,
      totalPrice,
      startsAt: now,
      endsAt: new Date(now.getTime() + pkg.validityDays * day),
      status: 'ACTIVE',
      createdById: admin.id,
    },
  });
  await prisma.payment.create({
    data: {
      ptEnrollmentId: enrollment.id,
      amount: totalPrice,
      method: 'CARD_POS',
      receiptNumber: nextReceipt(),
      createdById: admin.id,
    },
  });
  await prisma.ptSessionCreditTransaction.create({
    data: { enrollmentId: enrollment.id, delta: pkg.sessionCount, reason: 'PURCHASE' },
  });
  await prisma.user.update({
    where: { id: demoMember.id },
    data: { assignedTrainerId: trainer.userId },
  });

  // حصة مكتملة (بعمولة) وحصة قادمة
  const completedStart = new Date(now.getTime() - 2 * day);
  completedStart.setUTCHours(15, 0, 0, 0);
  const completed = await prisma.ptSession.create({
    data: {
      enrollmentId: enrollment.id,
      memberId: demoMember.id,
      trainerId: trainer.userId,
      startAt: completedStart,
      endAt: new Date(completedStart.getTime() + 3_600_000),
      status: 'COMPLETED',
      commissionAmount: Number(trainer.sessionPrice) * 0.4,
    },
  });
  await prisma.ptSessionCreditTransaction.create({
    data: { enrollmentId: enrollment.id, delta: -1, reason: 'COMPLETION', sessionId: completed.id },
  });
  await prisma.trainerCommission.create({
    data: {
      trainerId: trainer.userId,
      sessionId: completed.id,
      amount: Number(trainer.sessionPrice) * 0.4,
      rateSnapshot: trainer.commissionRate,
    },
  });
  const upcomingStart = new Date(now.getTime() + 2 * day);
  upcomingStart.setUTCHours(15, 0, 0, 0);
  await prisma.ptSession.create({
    data: {
      enrollmentId: enrollment.id,
      memberId: demoMember.id,
      trainerId: trainer.userId,
      startAt: upcomingStart,
      endAt: new Date(upcomingStart.getTime() + 3_600_000),
      status: 'BOOKED',
    },
  });

  console.log('Seed done. Demo accounts use ADMIN_PASSWORD / DEMO_PASSWORD from the environment.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
