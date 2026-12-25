import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app';
import { prisma } from '../src/prisma';

// Integration tests against a real PostgreSQL database (gym_test):
// constraints, transactions and ownership are exercised for real.
const PASSWORD = 'Test123!';

async function login(email: string) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  const cookies = res.headers['set-cookie'] as unknown as string[];
  const csrf = cookies
    .find((c) => c.startsWith('iron_csrf='))
    ?.split(';')[0]
    .split('=')[1];
  return { agent, csrf: csrf!, user: res.body.user };
}

let admin: Awaited<ReturnType<typeof login>>;
let trainer: Awaited<ReturnType<typeof login>>;
let member: Awaited<ReturnType<typeof login>>;
let member2: Awaited<ReturnType<typeof login>>;
let planId: string;
let packageId: string;
let trainerId: string;
let membershipId: string;
let enrollmentId: string;

beforeAll(async () => {
  // نظافة كاملة قبل التيست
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
    data: { userId: trainerId, sessionPrice: 300, commissionRate: 40, maxActiveClients: 1 },
  });
  // متاح كل يوم 00:00–23:59 عشان التيست ما يعتمدش على الساعة
  await prisma.trainerAvailability.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      trainerId, weekday, startTime: '00:00', endTime: '23:59',
    })),
  });
  await prisma.user.create({
    data: { name: 'Member', email: 'member@test.local', passwordHash: hash, role: 'MEMBER' },
  });
  await prisma.user.create({
    data: { name: 'Member Two', email: 'member2@test.local', passwordHash: hash, role: 'MEMBER' },
  });
  const plan = await prisma.membershipPlan.create({
    data: { name: '1 Month', price: 500, durationDays: 30 },
  });
  planId = plan.id;
  const pkg = await prisma.ptPackage.create({
    data: { name: 'PT 4', sessionCount: 4, validityDays: 60, discountPercent: 0 },
  });
  packageId = pkg.id;

  admin = await login('admin@test.local');
  trainer = await login('trainer@test.local');
  member = await login('member@test.local');
  member2 = await login('member2@test.local');
});

describe('auth & authorization', () => {
  it('public signup is at /auth/signup, not /auth/register', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'X', email: 'x@test.local', password: PASSWORD });
    expect(res.status).toBe(404);
  });

  it('rejects unauthenticated and wrong-role access', async () => {
    expect((await request(app).get('/api/v1/admin/members')).status).toBe(401);
    expect((await member.agent.get('/api/v1/admin/members')).status).toBe(403);
    expect((await trainer.agent.get('/api/v1/member/dashboard')).status).toBe(403);
  });

  it('requires CSRF token on mutations', async () => {
    const res = await admin.agent.post('/api/v1/admin/membership-plans').send({
      name: 'X', price: 100, durationDays: 10,
    });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('password reset works once and kills sessions', async () => {
    const forgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'member2@test.local' });
    expect(forgot.body.resetToken).toBeTruthy();
    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: forgot.body.resetToken, password: 'NewPass123!' });
    expect(reset.status).toBe(200);
    const reuse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: forgot.body.resetToken, password: 'NewPass123!' });
    expect(reuse.status).toBe(400);
    // جلسة member2 القديمة اتقفلت
    expect((await member2.agent.get('/api/v1/auth/me')).status).toBe(401);
    // رجّع كلمة المرور للتيستات اللي بعدها
    await prisma.user.update({
      where: { email: 'member2@test.local' },
      data: { passwordHash: await bcrypt.hash(PASSWORD, 10) },
    });
    member2 = await login('member2@test.local');
  });
});

describe('membership & payments', () => {
  it('partial payment does not activate; full payment does', async () => {
    const req = await member.agent
      .post('/api/v1/member/membership/request')
      .set('x-csrf-token', member.csrf)
      .send({ planId });
    expect(req.status).toBe(201);
    membershipId = req.body.data.id;
    expect(req.body.data.status).toBe('PENDING_PAYMENT');

    const partial = await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ membershipId, amount: 200, method: 'CASH' });
    expect(partial.status).toBe(201);
    let detail = await admin.agent.get(`/api/v1/admin/memberships/${membershipId}`);
    expect(detail.body.data.status).toBe('PENDING_PAYMENT');
    expect(Number(detail.body.data.balance)).toBe(300);

    await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ membershipId, amount: 300, method: 'INSTAPAY' });
    detail = await admin.agent.get(`/api/v1/admin/memberships/${membershipId}`);
    expect(detail.body.data.status).toBe('ACTIVE');
  });

  it('payment linked to both targets is rejected', async () => {
    const res = await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ membershipId, ptEnrollmentId: membershipId, amount: 10, method: 'CASH' });
    expect(res.status).toBe(422);
  });

  it('refund is a new record and keeps the original payment', async () => {
    const payments = await admin.agent.get('/api/v1/admin/payments');
    const payment = payments.body.data[0];
    const refund = await admin.agent
      .post(`/api/v1/admin/payments/${payment.id}/refunds`)
      .set('x-csrf-token', admin.csrf)
      .send({ amount: 50, reason: 'Test refund' });
    expect(refund.status).toBe(201);
    const after = await prisma.payment.findUnique({
      where: { id: payment.id },
      include: { refunds: true },
    });
    expect(after).toBeTruthy();
    expect(after!.refunds).toHaveLength(1);
    expect(Number(after!.amount)).toBe(Number(payment.amount));
  });
});

describe('attendance', () => {
  it('blocks check-in without active membership and duplicate check-in', async () => {
    const blocked = await admin.agent
      .post('/api/v1/admin/attendance/check-in')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: member2.user.id });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('NO_MEMBERSHIP');

    const ok = await admin.agent
      .post('/api/v1/admin/attendance/check-in')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: member.user.id });
    expect(ok.status).toBe(201);

    const dup = await admin.agent
      .post('/api/v1/admin/attendance/check-in')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: member.user.id });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_CHECKED_IN');

    await admin.agent
      .post(`/api/v1/admin/attendance/${ok.body.data.id}/check-out`)
      .set('x-csrf-token', admin.csrf)
      .send({});
    const again = await admin.agent
      .post('/api/v1/admin/attendance/check-in')
      .set('x-csrf-token', admin.csrf)
      .send({ memberId: member.user.id });
    expect(again.status).toBe(201);
  });
});

describe('personal training cycle', () => {
  it('member requests PT, admin payment activates with credit', async () => {
    const req = await member.agent
      .post('/api/v1/member/pt/request')
      .set('x-csrf-token', member.csrf)
      .send({ trainerId, packageId });
    expect(req.status).toBe(201);
    enrollmentId = req.body.data.id;
    expect(Number(req.body.data.totalPrice)).toBe(1200); // 300 x 4, no discount

    await admin.agent
      .post('/api/v1/admin/payments')
      .set('x-csrf-token', admin.csrf)
      .send({ ptEnrollmentId: enrollmentId, amount: 1200, method: 'CARD_POS' });
    const pt = await member.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].status).toBe('ACTIVE');
    expect(pt.body.data[0].remainingSessions).toBe(4);
  });

  it('trainer at capacity cannot accept another client', async () => {
    // maxActiveClients = 1 والعضو الأول واخد المكان
    const res = await member2.agent
      .post('/api/v1/member/pt/request')
      .set('x-csrf-token', member2.csrf)
      .send({ trainerId, packageId });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TRAINER_FULL');
  });

  it('booking does not deduct; completion deducts and creates commission', async () => {
    const startAt = new Date(Date.now() + 3 * 86_400_000);
    startAt.setUTCHours(15, 0, 0, 0);
    const booked = await member.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', member.csrf)
      .send({ enrollmentId, startAt: startAt.toISOString() });
    expect(booked.status).toBe(201);

    // حجز متداخل لنفس العضو يترفض بكود محجوز قبل كده المميز
    const overlap = await member.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', member.csrf)
      .send({ enrollmentId, startAt: new Date(startAt.getTime() + 1_800_000).toISOString() });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('ALREADY_BOOKED');

    let pt = await member.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].remainingSessions).toBe(4);

    const completed = await trainer.agent
      .post(`/api/v1/trainer/sessions/${booked.body.data.id}/complete`)
      .set('x-csrf-token', trainer.csrf)
      .send({});
    expect(completed.status).toBe(200);

    pt = await member.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].remainingSessions).toBe(3);

    const earnings = await trainer.agent.get('/api/v1/trainer/earnings');
    expect(earnings.body.data.commissions).toHaveLength(1);
    expect(Number(earnings.body.data.commissions[0].amount)).toBe(120); // 40% of 300
  });

  it('early cancel keeps credit, late cancel deducts', async () => {
    const earlyStart = new Date(Date.now() + 4 * 86_400_000);
    earlyStart.setUTCHours(15, 0, 0, 0);
    const early = await member.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', member.csrf)
      .send({ enrollmentId, startAt: earlyStart.toISOString() });
    await member.agent
      .post(`/api/v1/member/pt/sessions/${early.body.data.id}/cancel`)
      .set('x-csrf-token', member.csrf)
      .send({});
    let pt = await member.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].remainingSessions).toBe(3);

    // حصة جوه نافذة الإلغاء المتأخر (<12 ساعة) لكن ما تعديش منتصف ليل
    // القاهرة، وإلا التوفر (00:00–23:59) يرفضها لما التيست يشتغل بالليل
    const cairoDay = (d: Date) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
    const lateStart = [2, 4, 6, 8, 10]
      .map((h) => new Date(Date.now() + h * 3_600_000))
      .find((d) => cairoDay(d) === cairoDay(new Date(d.getTime() + 3_600_000)))!;
    const late = await member.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', member.csrf)
      .send({ enrollmentId, startAt: lateStart.toISOString() });
    expect(late.status).toBe(201);
    const cancelled = await member.agent
      .post(`/api/v1/member/pt/sessions/${late.body.data.id}/cancel`)
      .set('x-csrf-token', member.csrf)
      .send({});
    expect(cancelled.body.data.status).toBe('LATE_CANCELLED');
    pt = await member.agent.get('/api/v1/member/pt');
    expect(pt.body.data[0].remainingSessions).toBe(2);
  });

  it('member cannot book on another member enrollment', async () => {
    const res = await member2.agent
      .post('/api/v1/member/pt/sessions')
      .set('x-csrf-token', member2.csrf)
      .send({ enrollmentId, startAt: new Date(Date.now() + 5 * 86_400_000).toISOString() });
    expect(res.status).toBe(403);
  });

  it('trainer cannot see a non-client member', async () => {
    const res = await trainer.agent.get(`/api/v1/trainer/clients/${member2.user.id}`);
    expect(res.status).toBe(403);
  });

  it('commission cannot be paid out twice', async () => {
    const commissions = await admin.agent.get('/api/v1/admin/commissions?status=PENDING');
    const commissionId = commissions.body.data[0].id;
    const payout = await admin.agent
      .post('/api/v1/admin/payouts')
      .set('x-csrf-token', admin.csrf)
      .send({ trainerId, commissionIds: [commissionId], method: 'CASH' });
    expect(payout.status).toBe(201);
    expect(Number(payout.body.data.totalAmount)).toBe(120);

    const again = await admin.agent
      .post('/api/v1/admin/payouts')
      .set('x-csrf-token', admin.csrf)
      .send({ trainerId, commissionIds: [commissionId], method: 'CASH' });
    expect(again.status).toBe(409);
  });
});
