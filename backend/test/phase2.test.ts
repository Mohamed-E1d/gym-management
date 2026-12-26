import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app';
import { prisma } from '../src/prisma';
import { cairoLocalToUtc, cairoToday } from '../src/lib/dates';

// Phase 2 backend: signup, sandbox checkout/webhook, email outbox,
// reminders/WhatsApp links, QR attendance, group classes,
// freeze/transfer/family/installments, PT slots, audit trail.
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
let member: Awaited<ReturnType<typeof login>>;
let member2: Awaited<ReturnType<typeof login>>;
let planId: string;
let familyPlanId: string;
let packageId: string;
let trainerId: string;
let memberMembershipId: string;

async function activeMembership(memberId: string, endInDays = 20) {
  const today = cairoToday();
  return prisma.membership.create({
    data: {
      memberId,
      planId,
      startDate: new Date(today.getTime() - 10 * DAY),
      endDate: new Date(today.getTime() + endInDays * DAY),
      status: 'ACTIVE',
      priceSnapshot: 500,
    },
  });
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
  const trainerUser = await prisma.user.create({
    data: { name: 'Trainer', email: 'trainer@test.local', passwordHash: hash, role: 'TRAINER' },
  });
  trainerId = trainerUser.id;
  await prisma.trainerProfile.create({
    data: { userId: trainerId, sessionPrice: 300, commissionRate: 40, maxActiveClients: 20 },
  });
  await prisma.trainerAvailability.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      trainerId, weekday, startTime: '10:00', endTime: '13:00',
    })),
  });
  await prisma.user.create({
    data: { name: 'Member One', email: 'member@test.local', passwordHash: hash, role: 'MEMBER', phone: '01012345678' },
  });
  await prisma.user.create({
    data: { name: 'Member Two', email: 'member2@test.local', passwordHash: hash, role: 'MEMBER', phone: '01112345678' },
  });
  planId = (await prisma.membershipPlan.create({
    data: { name: '1 Month', price: 500, durationDays: 30 },
  })).id;
  familyPlanId = (await prisma.membershipPlan.create({
    data: { name: 'Family', price: 900, durationDays: 30, isFamily: true, maxFamilyMembers: 2 },
  })).id;
  packageId = (await prisma.ptPackage.create({
    data: { name: 'PT 4', sessionCount: 4, validityDays: 60, discountPercent: 0 },
  })).id;

  admin = await login('admin@test.local');
  member = await login('member@test.local');
  member2 = await login('member2@test.local');
  memberMembershipId = (await activeMembership(member.user.id)).id;
  await activeMembership(member2.user.id);
});

describe('public signup', () => {
  it('creates a MEMBER, sets session cookies, rejects duplicate email', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/signup').send({
      name: 'New Member', email: 'new@test.local', password: PASSWORD, phone: '01212345678',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('MEMBER');
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('iron_session='))).toBe(true);
    expect((await agent.get('/api/v1/auth/me')).status).toBe(200);

    const dup = await request(app).post('/api/v1/auth/signup').send({
      name: 'Copy', email: 'new@test.local', password: PASSWORD, phone: '01212345678',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const auditRow = await prisma.auditLog.findFirst({ where: { action: 'MEMBER_SIGNUP' } });
    expect(auditRow).toBeTruthy();
  });
});

describe('sandbox checkout + webhook', () => {
  let membershipId: string;
  let newMember: Awaited<ReturnType<typeof login>>;

  it('pending payment does not activate; failed simulate keeps it pending', async () => {
    newMember = await login('new@test.local');
    const req = await newMember.agent
      .post('/api/v1/member/membership/request')
      .set('x-csrf-token', newMember.csrf)
      .send({ planId });
    membershipId = req.body.data.id;

    const checkout = await newMember.agent
      .post('/api/v1/member/checkout')
      .set('x-csrf-token', newMember.csrf)
      .send({ membershipId });
    expect(checkout.status).toBe(201);
    expect(checkout.body.checkoutUrl).toBe(`/checkout/sandbox?paymentId=${checkout.body.paymentId}`);
    expect(Number(checkout.body.amount)).toBe(500);

    let detail = await admin.agent.get(`/api/v1/admin/memberships/${membershipId}`);
    expect(detail.body.data.status).toBe('PENDING_PAYMENT');
    expect(Number(detail.body.data.paidTotal)).toBe(0);

    const failed = await newMember.agent
      .post('/api/v1/member/checkout/simulate')
      .set('x-csrf-token', newMember.csrf)
      .send({ paymentId: checkout.body.paymentId, result: 'failed' });
    expect(failed.body.status).toBe('FAILED');
    detail = await admin.agent.get(`/api/v1/admin/memberships/${membershipId}`);
    expect(detail.body.data.status).toBe('PENDING_PAYMENT');
  });

  it('webhook needs a valid HMAC signature and is idempotent', async () => {
    const checkout = await newMember.agent
      .post('/api/v1/member/checkout')
      .set('x-csrf-token', newMember.csrf)
      .send({ membershipId });
    const payment = await prisma.payment.findUnique({ where: { id: checkout.body.paymentId } });
    const body = JSON.stringify({ providerRef: payment!.providerRef, status: 'success' });

    const unsigned = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .send(body);
    expect(unsigned.status).toBe(401);

    const signature = crypto
      .createHmac('sha256', 'test-webhook-secret')
      .update(body)
      .digest('hex');
    const signed = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signature)
      .send(body);
    expect(signed.status).toBe(200);
    expect(signed.body.status).toBe('COMPLETED');

    const again = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-webhook-signature', signature)
      .send(body);
    expect(again.body.alreadyProcessed).toBe(true);

    const detail = await admin.agent.get(`/api/v1/admin/memberships/${membershipId}`);
    expect(detail.body.data.status).toBe('ACTIVE');

    // receipt email queued honestly (no RESEND_API_KEY in tests)
    const receipt = await prisma.emailOutbox.findFirst({
      where: { dedupeKey: `receipt:${payment!.id}` },
    });
    expect(receipt?.status).toBe('QUEUED_NO_PROVIDER');
    expect(receipt?.body).toMatch(/\d{2}\/\d{2}\/\d{4}/);
  });

  it('PT checkout activates the enrollment with credit', async () => {
    const req = await newMember.agent
      .post('/api/v1/member/pt/request')
      .set('x-csrf-token', newMember.csrf)
      .send({ trainerId, packageId });
    expect(req.status).toBe(201);
    const checkout = await newMember.agent
      .post('/api/v1/member/checkout')
      .set('x-csrf-token', newMember.csrf)
      .send({ ptEnrollmentId: req.body.data.id });
    expect(Number(checkout.body.amount)).toBe(1200);
    const sim = await newMember.agent
      .post('/api/v1/member/checkout/simulate')
      .set('x-csrf-token', newMember.csrf)
      .send({ paymentId: checkout.body.paymentId, result: 'success' });
    expect(sim.body.status).toBe('COMPLETED');
    const pt = await newMember.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].status).toBe('ACTIVE');
    expect(pt.body.data[0].remainingSessions).toBe(4);
  });
});

describe('email + reminders + whatsapp', () => {
  it('password reset email contains a real APP_URL link in the outbox', async () => {
    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'member@test.local' });
    const row = await prisma.emailOutbox.findFirst({
      where: { to: 'member@test.local', subject: { contains: 'Reset' } },
      orderBy: { createdAt: 'desc' },
    });
    expect(row?.status).toBe('QUEUED_NO_PROVIDER');
    expect(row?.body).toContain('/reset-password?token=');
  });

  it('reminders run once per day and expiring list has whatsappUrl', async () => {
    await activeMembership(member.user.id, 3);
    const run = await admin.agent
      .post('/api/v1/admin/reminders/run')
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(run.status).toBe(200);
    expect(run.body.data.created).toBeGreaterThanOrEqual(1);
    const reminder = run.body.data.reminders.find((r: { daysLeft: number }) => r.daysLeft === 3);
    expect(reminder.whatsappUrl).toContain('https://wa.me/201012345678');
    expect(reminder.endDateDisplay).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    const second = await admin.agent
      .post('/api/v1/admin/reminders/run')
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(second.body.data.created).toBe(0);
    expect(second.body.data.skipped).toBeGreaterThanOrEqual(1);

    const expiring = await admin.agent.get('/api/v1/admin/memberships/expiring?days=7');
    expect(expiring.status).toBe(200);
    expect(expiring.body.data[0].phone).toBeTruthy();
    expect(expiring.body.data[0].whatsappUrl).toContain('wa.me/');
  });
});

describe('QR attendance', () => {
  it('scan checks in, rapid duplicate does not check out, explicit confirm checks out', async () => {
    const qr = await member.agent.get('/api/v1/member/qr');
    expect(qr.body.qrToken).toBeTruthy();

    const first = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken });
    expect(first.status).toBe(201);
    expect(first.body.action).toBe('CHECKED_IN');

    expect(first.body.member.name).toBe('Member One');
    expect(first.body.direction).toBe('CHECK_IN');

    const duplicate = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken });
    expect(duplicate.status).toBe(409);
    // نفس كود الدخول اليدوي عشان الفرونت يترجمه، والسبب الفرعي في details
    expect(duplicate.body.error.code).toBe('ALREADY_CHECKED_IN');
    expect(duplicate.body.error.details.reason).toBe('DUPLICATE_SCAN_TOO_SOON');
    expect(duplicate.body.error.details.currentlyIn).toBe(true);
    expect(duplicate.body.error.details.member.name).toBe('Member One');
    expect(duplicate.body.error.details.direction).toBe('CHECK_OUT');
    expect(await prisma.attendance.count({
      where: { memberId: member.user.id, checkOutAt: null },
    })).toBe(1);

    const second = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: qr.body.qrToken, direction: 'CHECK_OUT', confirmCheckOut: true });
    expect(second.body.action).toBe('CHECKED_OUT');
    expect(second.body.member.name).toBe('Member One');
    expect(second.body.direction).toBe('CHECK_OUT');

    const unknown = await admin.agent
      .post('/api/v1/admin/attendance/scan')
      .set('x-csrf-token', admin.csrf)
      .send({ qrToken: 'no-such-token' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('QR_NOT_RECOGNIZED');
  });
});

describe('group classes + waitlist', () => {
  it('capacity fills, waitlist promotes on cancel with notification', async () => {
    const startsAt = new Date(Date.now() + 2 * DAY);
    const created = await admin.agent
      .post('/api/v1/admin/classes')
      .set('x-csrf-token', admin.csrf)
      .send({
        name: 'HIIT', trainerId,
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 3_600_000).toISOString(),
        capacity: 1, location: 'Studio A',
      });
    expect(created.status).toBe(201);
    const classId = created.body.data.id;

    const pub = await request(app).get('/api/v1/public/classes');
    expect(pub.body.data.some((c: { id: string }) => c.id === classId)).toBe(true);

    const booked = await member.agent
      .post(`/api/v1/member/classes/${classId}/book`)
      .set('x-csrf-token', member.csrf)
      .send({});
    expect(booked.body.data.status).toBe('BOOKED');

    const dup = await member.agent
      .post(`/api/v1/member/classes/${classId}/book`)
      .set('x-csrf-token', member.csrf)
      .send({});
    expect(dup.status).toBe(409);

    const waitlisted = await member2.agent
      .post(`/api/v1/member/classes/${classId}/book`)
      .set('x-csrf-token', member2.csrf)
      .send({});
    expect(waitlisted.body.data.status).toBe('WAITLISTED');
    expect(waitlisted.body.data.position).toBe(1);

    await member.agent
      .post(`/api/v1/member/classes/${classId}/cancel`)
      .set('x-csrf-token', member.csrf)
      .send({});
    const mine = await member2.agent.get('/api/v1/member/classes');
    const row = mine.body.data.find((c: { id: string }) => c.id === classId);
    expect(row.myBooking.status).toBe('BOOKED');
    const note = await prisma.notification.findFirst({
      where: { userId: member2.user.id, type: 'CLASS_WAITLIST_PROMOTED' },
    });
    expect(note).toBeTruthy();

    const bookings = await admin.agent.get(`/api/v1/admin/classes/${classId}/bookings`);
    expect(bookings.body.data.bookings.length).toBe(2);
  });
});

describe('freeze / transfer / family / installments', () => {
  it('freeze then unfreeze extends endDate by the frozen days', async () => {
    const before = await prisma.membership.findUnique({ where: { id: memberMembershipId } });
    const frozen = await admin.agent
      .post(`/api/v1/admin/memberships/${memberMembershipId}/freeze`)
      .set('x-csrf-token', admin.csrf)
      .send({ days: 10 });
    expect(frozen.body.data.status).toBe('FROZEN');
    const unfrozen = await admin.agent
      .post(`/api/v1/admin/memberships/${memberMembershipId}/unfreeze`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    expect(unfrozen.body.data.status).toBe('ACTIVE');
    const after = await prisma.membership.findUnique({ where: { id: memberMembershipId } });
    expect(after!.endDate.getTime() - before!.endDate.getTime()).toBe(10 * DAY);
  });

  it('transfer moves the membership and writes audit', async () => {
    const res = await admin.agent
      .post(`/api/v1/admin/memberships/${memberMembershipId}/transfer`)
      .set('x-csrf-token', admin.csrf)
      .send({ toMemberId: member2.user.id });
    expect(res.status).toBe(200);
    expect(res.body.data.memberId).toBe(member2.user.id);
    const row = await prisma.auditLog.findFirst({
      where: { action: 'MEMBERSHIP_TRANSFERRED', entityId: memberMembershipId },
    });
    expect(row).toBeTruthy();
  });

  it('family size is capped by the plan', async () => {
    const tooBig = await member.agent
      .post('/api/v1/member/membership/request')
      .set('x-csrf-token', member.csrf)
      .send({ planId: familyPlanId, familySize: 3 });
    expect(tooBig.status).toBe(409);
    const ok = await member.agent
      .post('/api/v1/member/membership/request')
      .set('x-csrf-token', member.csrf)
      .send({ planId: familyPlanId, familySize: 2 });
    expect(ok.status).toBe(201);
    expect(ok.body.data.familySize).toBe(2);
  });

  it('installments activate after the first installment; outstanding stays visible', async () => {
    const req = await member2.agent
      .post('/api/v1/member/membership/request')
      .set('x-csrf-token', member2.csrf)
      .send({ planId: familyPlanId, familySize: 2, installmentCount: 3 });
    expect(req.status).toBe(201);
    expect(Number(req.body.data.installmentAmount)).toBe(300);

    const checkout = await member2.agent
      .post('/api/v1/member/checkout')
      .set('x-csrf-token', member2.csrf)
      .send({ membershipId: req.body.data.id });
    expect(Number(checkout.body.amount)).toBe(300); // one installment
    await member2.agent
      .post('/api/v1/member/checkout/simulate')
      .set('x-csrf-token', member2.csrf)
      .send({ paymentId: checkout.body.paymentId, result: 'success' });

    const mine = await member2.agent.get('/api/v1/member/membership');
    const row = mine.body.data.find((m: { id: string }) => m.id === req.body.data.id);
    expect(row.status).toBe('ACTIVE');
    expect(Number(row.outstanding)).toBe(600);
    expect(row.endDateDisplay).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });
});

describe('admin members search/pagination + PT slots + audit', () => {
  it('searches by phone and paginates with total', async () => {
    const res = await admin.agent.get('/api/v1/admin/members?q=0101234&page=1&pageSize=1');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data[0].email).toBe('member@test.local');
    const page2 = await admin.agent.get('/api/v1/admin/members?page=2&pageSize=2');
    expect(page2.body.page).toBe(2);
    expect(page2.body.total).toBeGreaterThanOrEqual(3);
  });

  it('slots come from availability minus booked sessions', async () => {
    const tomorrow = new Date(cairoToday().getTime() + DAY);
    const dateStr = tomorrow.toISOString().slice(0, 10);
    const enrollment = await prisma.ptEnrollment.findFirst({ where: { trainerId } });
    await prisma.ptSession.create({
      data: {
        enrollmentId: enrollment!.id,
        memberId: enrollment!.memberId,
        trainerId,
        startAt: cairoLocalToUtc(dateStr, '11:00'),
        endAt: cairoLocalToUtc(dateStr, '12:00'),
        status: 'BOOKED',
      },
    });
    const res = await member.agent.get(`/api/v1/member/pt/trainers/${trainerId}/slots?date=${dateStr}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    const availableTimes = res.body.data
      .filter((slot: { available: boolean }) => slot.available)
      .map((slot: { startTime: string }) => slot.startTime);
    expect(availableTimes).toContain('10:00');
    expect(availableTimes).not.toContain('11:00');
    expect(availableTimes).toContain('12:00');
    const taken = res.body.data.find((slot: { startTime: string }) => slot.startTime === '11:00');
    expect(taken.available).toBe(false);
    expect(taken.unavailableReason).toBe('SESSION_CONFLICT');
  });

  it('audit log records the sensitive actions', async () => {
    const actions = (await prisma.auditLog.findMany({ select: { action: true } })).map((a) => a.action);
    for (const expected of [
      'MEMBER_SIGNUP', 'CHECKOUT_CREATED', 'PAYMENT_COMPLETED', 'MEMBERSHIP_FROZEN',
      'MEMBERSHIP_UNFROZEN', 'MEMBERSHIP_TRANSFERRED', 'CLASS_CREATED', 'REMINDERS_RUN',
    ]) {
      expect(actions).toContain(expected);
    }
  });
});
