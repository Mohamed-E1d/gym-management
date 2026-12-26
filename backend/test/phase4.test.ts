import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app';
import { prisma } from '../src/prisma';
import { addDaysToDateString, cairoDateString, cairoLocalToUtc, cairoToday } from '../src/lib/dates';

// Phase 4 operations: reception intake/renewal in one request, safe QR,
// distinct rejection codes, PT slots/booking, class booking status,
// payment statements, dashboard cash/currently-in, reports and day close.
const PASSWORD = 'Test123!';
const DAY = 86_400_000;

async function login(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  const cookies = res.headers['set-cookie'] as unknown as string[];
  const csrf = cookies.find((c) => c.startsWith('iron_csrf='))?.split(';')[0].split('=')[1];
  return { agent, csrf: csrf!, user: res.body.user };
}

let admin: Awaited<ReturnType<typeof login>>;
let planId: string;
let renewalPlanId: string;
let packageId: string;
let trainerId: string;
let intakeMember: Awaited<ReturnType<typeof login>>;
let intakeMembershipId: string;
let enrollmentId: string;

async function makeMember(
  email: string,
  membership?: 'ACTIVE' | 'EXPIRED' | 'PENDING_PAYMENT' | 'SUSPENDED',
  status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE',
) {
  const member = await prisma.user.create({
    data: {
      name: email.split('@')[0],
      email,
      passwordHash: await bcrypt.hash(PASSWORD, 10),
      role: 'MEMBER',
      status,
      phone: '01000000000',
    },
  });
  if (membership) {
    const today = cairoToday();
    await prisma.membership.create({
      data: {
        memberId: member.id,
        planId,
        startDate: new Date(today.getTime() - (membership === 'EXPIRED' ? 60 : 5) * DAY),
        endDate: new Date(today.getTime() + (membership === 'EXPIRED' ? -1 : 25) * DAY),
        status: membership,
        priceSnapshot: 500,
      },
    });
  }
  return member;
}

beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE users, membership_plans, pt_packages, gym_settings RESTART IDENTITY CASCADE',
  );
  await prisma.gymSettings.create({ data: { id: 1 } });
  const hash = await bcrypt.hash(PASSWORD, 10);
  await prisma.user.create({
    data: { name: 'Admin', email: 'admin@test.local', passwordHash: hash, role: 'ADMIN' },
  });
  const trainer = await prisma.user.create({
    data: { name: 'Coach One', email: 'trainer@test.local', passwordHash: hash, role: 'TRAINER' },
  });
  trainerId = trainer.id;
  await prisma.trainerProfile.create({
    data: { userId: trainerId, sessionPrice: 300, commissionRate: 40, maxActiveClients: 20 },
  });
  await prisma.trainerAvailability.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      trainerId, weekday, startTime: '10:00', endTime: '13:00',
    })),
  });
  planId = (await prisma.membershipPlan.create({
    data: { name: '1 Month', price: 500, durationDays: 30 },
  })).id;
  renewalPlanId = (await prisma.membershipPlan.create({
    data: { name: '3 Months', price: 1300, durationDays: 90 },
  })).id;
  packageId = (await prisma.ptPackage.create({
    data: { name: 'PT 4', sessionCount: 4, validityDays: 60, discountPercent: 0 },
  })).id;
  admin = await login('admin@test.local');
});

describe('reception one-step operations', () => {
  it('creates member + plan + payment + receipt atomically and idempotently', async () => {
    const payload = {
      member: {
        name: 'Intake Member',
        email: 'intake@test.local',
        password: PASSWORD,
        phone: '01011112222',
      },
      planId,
      payment: { method: 'CASH' },
    };
    const res = await admin.agent
      .post('/api/v1/admin/members/with-membership')
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'intake-test-1')
      .send(payload);
    expect(res.status).toBe(201);
    expect(res.body.data.member.email).toBe('intake@test.local');
    expect(res.body.data.membership.status).toBe('ACTIVE');
    expect(res.body.data.payment.purpose).toBe('MEMBERSHIP_PLAN');
    expect(res.body.data.payment.statement.label).toContain('1 Month');
    expect(res.body.data.receipt.statement.planName).toBe('1 Month');
    expect(res.body.data.receipt.member.name).toBe('Intake Member');
    intakeMembershipId = res.body.data.membership.id;

    const replay = await admin.agent
      .post('/api/v1/admin/members/with-membership')
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'intake-test-1')
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);
    expect(await prisma.user.count({ where: { email: 'intake@test.local' } })).toBe(1);
    expect(await prisma.payment.count({ where: { membershipId: intakeMembershipId } })).toBe(1);

    const duplicate = await admin.agent
      .post('/api/v1/admin/members/with-membership')
      .set('x-csrf-token', admin.csrf)
      .send(payload);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN');
    intakeMember = await login('intake@test.local');
  });

  it('renews with payment and receipt in one operation', async () => {
    const res = await admin.agent
      .post(`/api/v1/admin/memberships/${intakeMembershipId}/renew`)
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'renew-test-1')
      .send({ planId: renewalPlanId, payment: { method: 'INSTAPAY' } });
    expect(res.status).toBe(201);
    expect(res.body.data.plan.name).toBe('3 Months');
    expect(res.body.data.status).toBe('ACTIVE');
    expect(res.body.data.payment.purpose).toBe('MEMBERSHIP_RENEWAL');
    expect(res.body.data.receipt.statement.label).toContain('Membership renewal');
    expect(Number(res.body.data.payment.amount)).toBe(1300);

    const replay = await admin.agent
      .post(`/api/v1/admin/memberships/${intakeMembershipId}/renew`)
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'renew-test-1')
      .send({ planId: renewalPlanId, payment: { method: 'INSTAPAY' } });
    expect(replay.body.data.id).toBe(res.body.data.id);
    expect(await prisma.payment.count({ where: { purpose: 'MEMBERSHIP_RENEWAL' } })).toBe(1);
  });

  it('reactivates a suspended member and a suspended membership', async () => {
    const member = await makeMember('reactivate@test.local', 'SUSPENDED');
    const suspended = await admin.agent
      .post(`/api/v1/admin/members/${member.id}/suspend`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(suspended.body.data.status).toBe('SUSPENDED');

    const blockedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: member.email, password: PASSWORD });
    expect(blockedLogin.status).toBe(403);
    expect(blockedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const reactivated = await admin.agent
      .post(`/api/v1/admin/members/${member.id}/reactivate`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(reactivated.body.data.status).toBe('ACTIVE');
    expect(reactivated.body.previousStatus).toBe('SUSPENDED');
    await login(member.email);

    const membership = await prisma.membership.findFirst({ where: { memberId: member.id } });
    const membershipReactivated = await admin.agent
      .post(`/api/v1/admin/memberships/${membership!.id}/reactivate`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(membershipReactivated.body.data.status).toBe('ACTIVE');
  });
});

describe('distinct rejection codes', () => {
  it('separates suspended, expired, unpaid, and no-membership QR rejections', async () => {
    const cases = [
      { member: await makeMember('nomem@test.local'), code: 'NO_MEMBERSHIP' },
      { member: await makeMember('expired@test.local', 'EXPIRED'), code: 'MEMBERSHIP_EXPIRED' },
      { member: await makeMember('unpaid@test.local', 'PENDING_PAYMENT'), code: 'MEMBERSHIP_NOT_PAID' },
      { member: await makeMember('suspended@test.local', 'ACTIVE', 'SUSPENDED'), code: 'MEMBER_SUSPENDED' },
    ];
    for (const { member, code } of cases) {
      const res = await admin.agent
        .post('/api/v1/admin/attendance/scan')
        .set('x-csrf-token', admin.csrf)
        .send({ qrToken: member.qrToken, direction: 'CHECK_IN' });
      expect(res.status).toBe(code === 'MEMBER_SUSPENDED' ? 403 : 409);
      expect(res.body.error.code).toBe(code);
      expect(res.body.error.details.member.name).toBe(member.name);
    }
  });

  it('rejects overpayment and a payment for a missing target distinctly', async () => {
    const member = await makeMember('overpay@test.local', 'PENDING_PAYMENT');
    const membership = await prisma.membership.findFirst({ where: { memberId: member.id } });
    const over = await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ membershipId: membership!.id, amount: 501, method: 'CASH' });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('PAYMENT_EXCEEDS_BALANCE');

    const missing = await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({
        membershipId: '00000000-0000-4000-8000-000000000000',
        amount: 100,
        method: 'CASH',
      });
    expect(missing.status).toBe(404);
  });
});

describe('PT slots and booking', () => {
  it('returns an array of real slots, books one, and rejects duplicates/past/reschedule failure safely', async () => {
    const enrollmentRes = await admin.agent
      .post('/api/v1/admin/pt-enrollments')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: intakeMember.user.id, trainerId, packageId });
    expect(enrollmentRes.status).toBe(201);
    enrollmentId = enrollmentRes.body.data.id;
    const payment = await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ ptEnrollmentId: enrollmentId, amount: 1200, method: 'CARD_POS' });
    expect(payment.status).toBe(201);
    expect(payment.body.data.purpose).toBe('PT_PACKAGE');
    expect(payment.body.receipt.statement.trainerName).toBe('Coach One');
    expect(payment.body.receipt.statement.packageName).toBe('PT 4');

    const date = addDaysToDateString(cairoDateString(), 1);
    const slots = await intakeMember.agent.get(
      `/api/v1/member/pt/trainers/${trainerId}/slots?date=${date}&enrollmentId=${enrollmentId}`,
    );
    expect(slots.status).toBe(200);
    expect(Array.isArray(slots.body.data)).toBe(true);
    const ten = slots.body.data.find((slot: { startTime: string }) => slot.startTime === '10:00');
    expect(ten.available).toBe(true);

    const booked = await intakeMember.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', intakeMember.csrf)
      .send({ enrollmentId, startAt: ten.startAt });
    expect(booked.status).toBe(201);
    expect(booked.body.data.trainerName).toBe('Coach One');
    expect(booked.body.data.availableToBook).toBe(3);
    expect(booked.body.data.availableSessions).toBe(3);
    expect(booked.body.data.remainingSessions).toBe(4);
    expect(booked.body.data.upcomingBooked).toBe(1);

    // الحجز ما بيخصمش من الـledger، لكن المتاح للعرض ينقص بالحجز القائم:
    // باقة 4 وفيها حجز قائم ما تظهرش 4/4.
    const pt = await intakeMember.agent.get('/api/v1/member/pt');
    const enrollment = pt.body.data.find((e: { id: string }) => e.id === enrollmentId);
    expect(enrollment.remainingSessions).toBe(4);
    expect(enrollment.upcomingBooked).toBe(1);
    expect(enrollment.availableSessions).toBe(3);
    expect(enrollment.availableToBook).toBe(3);

    const memberDashboard = await intakeMember.agent.get('/api/v1/member/dashboard');
    expect(memberDashboard.body.data.remainingSessions).toBe(4);
    expect(memberDashboard.body.data.upcomingBooked).toBe(1);
    expect(memberDashboard.body.data.availableSessions).toBe(3);
    expect(memberDashboard.body.data.ptEnrollment.availableSessions).toBe(3);

    const duplicate = await intakeMember.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', intakeMember.csrf)
      .send({ enrollmentId, startAt: ten.startAt });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_BOOKED');

    const past = await intakeMember.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', intakeMember.csrf)
      .send({ enrollmentId, startAt: new Date(Date.now() - DAY).toISOString() });
    expect(past.body.error.code).toBe('SESSION_IN_PAST');

    const badReschedule = await intakeMember.agent
      .post(`/api/v1/member/pt/sessions/${booked.body.data.id}/reschedule`)
      .set('x-csrf-token', intakeMember.csrf)
      .send({ startAt: cairoLocalToUtc(date, '09:00').toISOString() });
    expect(badReschedule.body.error.code).toBe('OUTSIDE_AVAILABILITY');
    const stillBooked = await prisma.ptSession.findUnique({ where: { id: booked.body.data.id } });
    expect(stillBooked?.status).toBe('BOOKED');

    const eleven = slots.body.data.find((slot: { startTime: string }) => slot.startTime === '11:00');
    const rescheduled = await intakeMember.agent
      .post(`/api/v1/member/pt/sessions/${booked.body.data.id}/reschedule`)
      .set('x-csrf-token', intakeMember.csrf)
      .send({ startAt: eleven.startAt });
    expect(rescheduled.status).toBe(201);
    expect(rescheduled.body.data.rescheduledFromSessionId).toBe(booked.body.data.id);
  });
});

describe('class booking status, my classes, and cancel', () => {
  it('exposes booking state and distinct cancel errors', async () => {
    const startsAt = new Date(Date.now() + 2 * DAY);
    const created = await admin.agent
      .post('/api/v1/admin/classes')
      .set('x-csrf-token', admin.csrf)
      .send({
        name: 'Operations HIIT',
        trainerId,
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString(),
        capacity: 5,
        location: 'Studio A',
      });
    const classId = created.body.data.id;

    const before = await intakeMember.agent.get(`/api/v1/member/classes/${classId}/booking`);
    expect(before.body.booked).toBe(false);
    expect(before.body.data).toBeNull();

    const booked = await intakeMember.agent
      .post(`/api/v1/member/classes/${classId}/book`)
      .set('x-csrf-token', intakeMember.csrf)
      .send({});
    expect(booked.status).toBe(201);
    expect(booked.body.data.class.spotsLeft).toBe(4);

    const duplicate = await intakeMember.agent
      .post(`/api/v1/member/classes/${classId}/book`)
      .set('x-csrf-token', intakeMember.csrf)
      .send({});
    expect(duplicate.body.error.code).toBe('ALREADY_BOOKED');
    expect(duplicate.body.error.details.booking.status).toBe('BOOKED');

    const mine = await intakeMember.agent.get('/api/v1/member/classes/my?scope=upcoming');
    expect(mine.body.data.some((row: { classId: string }) => row.classId === classId)).toBe(true);
    const status = await intakeMember.agent.get(`/api/v1/member/classes/${classId}/booking`);
    expect(status.body.booked).toBe(true);
    expect(status.body.status).toBe('BOOKED');

    const cancelled = await intakeMember.agent
      .post(`/api/v1/member/classes/${classId}/cancel`)
      .set('x-csrf-token', intakeMember.csrf)
      .send({});
    expect(cancelled.body.data.status).toBe('CANCELLED');
    const again = await intakeMember.agent
      .delete(`/api/v1/member/classes/${classId}/booking`)
      .set('x-csrf-token', intakeMember.csrf);
    expect(again.body.error.code).toBe('CLASS_BOOKING_ALREADY_CANCELLED');
  });
});

describe('dashboard, reports, and day close', () => {
  it('shows today cash and who is inside, breaks revenue down, and closes the day once', async () => {
    const qr = await intakeMember.agent.get('/api/v1/member/qr');
    const checkIn = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken, direction: 'CHECK_IN' });
    expect(checkIn.status).toBe(201);
    expect(checkIn.body.member.name).toBe('Intake Member');
    expect(checkIn.body.direction).toBe('CHECK_IN');

    const dashboard = await admin.agent.get('/api/v1/admin/dashboard');
    expect(dashboard.status).toBe(200);
    expect(Number(dashboard.body.data.todayCash.net)).toBe(500);
    expect(Number(dashboard.body.data.todayRevenue.net)).toBe(3000);
    expect(dashboard.body.data.currentlyInCount).toBe(1);
    expect(dashboard.body.data.currentlyIn[0].memberName).toBe('Intake Member');

    const today = cairoDateString();
    const revenue = await admin.agent.get(`/api/v1/admin/reports/revenue?from=${today}&to=${today}`);
    expect(revenue.status).toBe(200);
    expect(Number(revenue.body.data.gross)).toBe(3000);
    expect(revenue.body.data.byMethod.find((row: { method: string }) => row.method === 'CASH').net).toBe('500');
    expect(revenue.body.data.byPlan.find((row: { planName: string }) => row.planName === '1 Month').net).toBe('500');
    expect(revenue.body.data.byPlan.find((row: { planName: string }) => row.planName === '3 Months').net).toBe('1300');
    expect(revenue.body.data.byTrainer[0].trainerName).toBe('Coach One');
    expect(Number(revenue.body.data.byTrainer[0].net)).toBe(1200);
    expect(revenue.body.data.byPurpose.map((row: { purpose: string }) => row.purpose)).toEqual(
      expect.arrayContaining(['MEMBERSHIP_PLAN', 'MEMBERSHIP_RENEWAL', 'PT_PACKAGE']),
    );

    const preview = await admin.agent.get(
      `/api/v1/admin/reports/day-close?date=${today}&openingCash=100`,
    );
    expect(preview.body.data.isClosed).toBe(false);
    expect(Number(preview.body.data.expectedCash)).toBe(600);
    expect(preview.body.data.operations.checkIns).toBe(1);

    const closed = await admin.agent
      .post('/api/v1/admin/reports/day-close')
      .set('x-csrf-token', admin.csrf)
      .send({ date: today, openingCash: 100, countedCash: 590, note: 'Test close' });
    expect(closed.status).toBe(201);
    expect(Number(closed.body.data.cashDifference)).toBe(-10);
    expect(closed.body.data.closed.closedByName).toBe('Admin');

    const again = await admin.agent
      .post('/api/v1/admin/reports/day-close')
      .set('x-csrf-token', admin.csrf)
      .send({ date: today, openingCash: 100, countedCash: 600 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('DAY_ALREADY_CLOSED');

    const autoScan = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken });
    expect(autoScan.status).toBe(409);
    expect(autoScan.body.error.code).toBe('ALREADY_CHECKED_IN');
    expect(['DUPLICATE_SCAN_TOO_SOON', 'CHECKOUT_CONFIRMATION_REQUIRED']).toContain(
      autoScan.body.error.details.reason,
    );
    expect(autoScan.body.error.details.member.name).toBe('Intake Member');
    const explicitOut = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken, direction: 'CHECK_OUT', confirmCheckOut: true });
    expect(explicitOut.body.action).toBe('CHECKED_OUT');
    expect(explicitOut.body.direction).toBe('CHECK_OUT');
  });
});

describe('review fixes', () => {
  it('rejects idempotency-key reuse with a different payload', async () => {
    const intake = await admin.agent
      .post('/api/v1/admin/members/with-membership')
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'intake-test-1')
      .send({
        member: {
          name: 'Intake Member',
          email: 'intake@test.local',
          password: PASSWORD,
          phone: '01011112222',
        },
        planId: renewalPlanId,
        payment: { method: 'CASH' },
      });
    expect(intake.status).toBe(409);
    expect(intake.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    const renew = await admin.agent
      .post(`/api/v1/admin/memberships/${intakeMembershipId}/renew`)
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', 'renew-test-1')
      .send({ planId: renewalPlanId, payment: { method: 'CASH' } });
    expect(renew.status).toBe(409);
    expect(renew.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('concurrent manual payments cannot overpay a membership', async () => {
    const member = await makeMember('concurrent-pay@test.local', 'PENDING_PAYMENT');
    const membership = await prisma.membership.findFirst({ where: { memberId: member.id } });
    const pay = (key: string) => admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .set('Idempotency-Key', key)
      .send({ membershipId: membership!.id, amount: 500, method: 'CASH' });
    const results = await Promise.all([pay('concurrent-1'), pay('concurrent-2')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.payment.count({ where: { membershipId: membership!.id } })).toBe(1);

    const pending = await prisma.payment.create({
      data: {
        membershipId: membership!.id,
        amount: 100,
        method: 'ONLINE',
        status: 'PENDING',
        provider: 'sandbox',
        receiptNumber: 'IRH-TEST-PENDING-REFUND',
      },
    });
    const refund = await admin.agent
      .post(`/api/v1/admin/payments/${pending.id}/refunds`)
      .set('x-csrf-token', admin.csrf)
      .send({ amount: 50, reason: 'Should not refund pending' });
    expect(refund.status).toBe(409);
    expect(refund.body.error.code).toBe('PAYMENT_NOT_REFUNDABLE');
  });

  it('today refund of an older payment appears in dashboard and day-close breakdowns', async () => {
    const member = await makeMember('refund-breakdown@test.local', 'ACTIVE');
    const membership = await prisma.membership.findFirst({ where: { memberId: member.id } });
    const oldPayment = await prisma.payment.create({
      data: {
        membershipId: membership!.id,
        amount: 500,
        purpose: 'MEMBERSHIP_PLAN',
        description: 'Membership plan: 1 Month',
        method: 'CASH',
        status: 'COMPLETED',
        paidAt: new Date(Date.now() - DAY),
        receiptNumber: 'IRH-TEST-OLD-PAYMENT',
      },
    });
    const refund = await admin.agent
      .post(`/api/v1/admin/payments/${oldPayment.id}/refunds`)
      .set('x-csrf-token', admin.csrf)
      .send({ amount: 200, reason: 'Partial refund today' });
    expect(refund.status).toBe(201);

    const dashboard = await admin.agent.get('/api/v1/admin/dashboard');
    const cash = dashboard.body.data.todayRevenue.byMethod
      .find((row: { method: string }) => row.method === 'CASH');
    expect(Number(cash.refunds)).toBe(200);
    const planPurpose = dashboard.body.data.todayRevenue.byPurpose
      .find((row: { purpose: string }) => row.purpose === 'MEMBERSHIP_PLAN');
    expect(Number(planPurpose.refunds)).toBe(200);

    const preview = await admin.agent.get(
      `/api/v1/admin/reports/day-close?date=${cairoDateString()}`,
    );
    expect(Number(preview.body.data.refunds)).toBe(200);
    const byPlan = preview.body.data.byPlan
      .find((row: { planName: string }) => row.planName === '1 Month');
    expect(Number(byPlan.refunds)).toBe(200);
    expect(Number(byPlan.net)).toBe(Number(byPlan.gross) - 200);
  });

  it('does not reactivate a suspended membership that already ended', async () => {
    const member = await makeMember('ended-suspended@test.local', 'SUSPENDED');
    const membership = await prisma.membership.findFirst({ where: { memberId: member.id } });
    await prisma.membership.update({
      where: { id: membership!.id },
      data: { endDate: new Date(cairoToday().getTime() - DAY) },
    });
    const res = await admin.agent
      .post(`/api/v1/admin/memberships/${membership!.id}/reactivate`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MEMBERSHIP_EXPIRED');
  });

  it('validates status and id filters instead of 500', async () => {
    const payments = await admin.agent.get('/api/v1/admin/payments?planId=abc');
    expect(payments.status).toBe(422);
    const sessions = await intakeMember.agent.get('/api/v1/member/pt/sessions?status=FOO');
    expect(sessions.status).toBe(422);
    const classes = await intakeMember.agent.get('/api/v1/member/classes/my?status=FOO');
    expect(classes.status).toBe(422);
    const slots = await intakeMember.agent.get(
      `/api/v1/member/pt/trainers/abc/slots?date=${cairoDateString()}`,
    );
    expect(slots.status).toBe(404);
  });

  it('stacks a new membership after a future paid renewal', async () => {
    const latest = await prisma.membership.findFirst({
      where: { memberId: intakeMember.user.id, status: 'ACTIVE' },
      orderBy: { endDate: 'desc' },
    });
    const res = await admin.agent
      .post('/api/v1/admin/memberships')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: intakeMember.user.id, planId });
    expect(res.status).toBe(201);
    expect(new Date(res.body.data.startDate).getTime())
      .toBe(latest!.endDate.getTime() + DAY);
  });
});

describe('attendance codes unified + effective membership status', () => {
  it('re-scanning a member who is inside returns ALREADY_CHECKED_IN, not a generic code', async () => {
    const member = await makeMember('rescan@test.local', 'ACTIVE');
    const first = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken });
    expect(first.status).toBe(201);

    const rapid = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken });
    expect(rapid.status).toBe(409);
    expect(rapid.body.error.code).toBe('ALREADY_CHECKED_IN');
    expect(rapid.body.error.message).toContain('already checked in');
    expect(rapid.body.error.details.reason).toBe('DUPLICATE_SCAN_TOO_SOON');
    expect(rapid.body.error.details.currentlyIn).toBe(true);
    expect(rapid.body.error.details.member.name).toBe(member.name);

    // بعد مهلة المنع نفس الكود الرئيسي، والسبب الفرعي تأكيد خروج
    await prisma.attendance.updateMany({
      where: { memberId: member.id, checkOutAt: null },
      data: { checkInAt: new Date(Date.now() - 10 * 60_000) },
    });
    const later = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken });
    expect(later.status).toBe(409);
    expect(later.body.error.code).toBe('ALREADY_CHECKED_IN');
    expect(later.body.error.details.reason).toBe('CHECKOUT_CONFIRMATION_REQUIRED');
    expect(later.body.error.details.requiresConfirmation).toBe(true);

    const out = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken, direction: 'CHECK_OUT', confirmCheckOut: true });
    expect(out.body.action).toBe('CHECKED_OUT');
  });

  it('suspended member gets MEMBER_SUSPENDED in QR and manual paths, even while inside', async () => {
    const member = await makeMember('suspended-inside@test.local', 'ACTIVE');
    const first = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken, direction: 'CHECK_IN' });
    expect(first.status).toBe(201);

    const suspended = await admin.agent
      .post(`/api/v1/admin/members/${member.id}/suspend`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(suspended.status).toBe(200);

    const scan = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken });
    expect(scan.status).toBe(403);
    expect(scan.body.error.code).toBe('MEMBER_SUSPENDED');
    expect(scan.body.error.details.currentlyIn).toBe(true);
    expect(scan.body.error.details.member.name).toBe(member.name);
    // لسه جوه: المسحة المرفوضة ما خرّجتهوش
    expect(await prisma.attendance.count({
      where: { memberId: member.id, checkOutAt: null },
    })).toBe(1);

    const manual = await admin.agent
      .post('/api/v1/admin/attendance/check-in')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: member.id });
    expect(manual.status).toBe(403);
    expect(manual.body.error.code).toBe('MEMBER_SUSPENDED');

    // الخروج الصريح لسه مسموح عشان يقدر يمشي
    const out = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken, direction: 'CHECK_OUT', confirmCheckOut: true });
    expect(out.body.action).toBe('CHECKED_OUT');
  });

  it('stored EXPIRED with a future end date is effectively ACTIVE everywhere', async () => {
    const member = await makeMember('stale-expired@test.local');
    const today = cairoToday();
    await prisma.membership.create({
      data: {
        memberId: member.id,
        planId,
        startDate: new Date(today.getTime() - 100 * DAY),
        endDate: new Date(today.getTime() + 78 * DAY),
        status: 'EXPIRED',
        priceSnapshot: 500,
      },
    });

    const list = await admin.agent.get('/api/v1/admin/members?q=stale-expired@test.local');
    expect(list.body.data[0].currentMembership.status).toBe('EXPIRED');
    expect(list.body.data[0].currentMembership.effectiveStatus).toBe('ACTIVE');

    const detail = await admin.agent.get(`/api/v1/admin/members/${member.id}`);
    expect(detail.body.data.memberships[0].effectiveStatus).toBe('ACTIVE');

    // الأهلية بالتواريخ: الدخول يعدّي بدل MEMBERSHIP_EXPIRED
    const scan = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken, direction: 'CHECK_IN' });
    expect(scan.status).toBe(201);
    expect(scan.body.action).toBe('CHECKED_IN');
  });

  it('stored ACTIVE past its end date is effectively EXPIRED', async () => {
    const member = await makeMember('stale-active@test.local');
    const today = cairoToday();
    await prisma.membership.create({
      data: {
        memberId: member.id,
        planId,
        startDate: new Date(today.getTime() - 40 * DAY),
        endDate: new Date(today.getTime() - 10 * DAY),
        status: 'ACTIVE',
        priceSnapshot: 500,
      },
    });

    const list = await admin.agent.get('/api/v1/admin/members?q=stale-active@test.local');
    expect(list.body.data[0].currentMembership.effectiveStatus).toBe('EXPIRED');

    const scan = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: member.qrToken, direction: 'CHECK_IN' });
    expect(scan.status).toBe(409);
    expect(scan.body.error.code).toBe('MEMBERSHIP_EXPIRED');
    expect(scan.body.error.details.latestMembership.effectiveStatus).toBe('EXPIRED');
  });
});
