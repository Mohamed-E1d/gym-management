import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../src/app';
import { prisma } from '../src/prisma';
import { cairoToday } from '../src/lib/dates';

// Phase 3 backend: honest forgot-password delivery status, member
// personal-data purge (hard delete vs anonymize), and the report /
// membership / classes aggregations that replaced the N+1 loops.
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
let trainerId: string;

async function makeMember(email: string, phone = '01099998888') {
  const hash = await bcrypt.hash(PASSWORD, 10);
  return prisma.user.create({
    data: { name: 'Purge Target', email, passwordHash: hash, role: 'MEMBER', phone },
  });
}

async function membershipWithPayment(
  memberId: string,
  payment: { amount: number; method: 'CASH' | 'ONLINE'; provider?: string; status?: 'COMPLETED' | 'FAILED' },
  membershipStatus: 'ACTIVE' | 'PENDING_PAYMENT' = 'ACTIVE',
) {
  const today = cairoToday();
  const membership = await prisma.membership.create({
    data: {
      memberId,
      planId,
      startDate: new Date(today.getTime() - 5 * DAY),
      endDate: new Date(today.getTime() + 25 * DAY),
      status: membershipStatus,
      priceSnapshot: 500,
    },
  });
  const row = await prisma.payment.create({
    data: {
      membershipId: membership.id,
      amount: payment.amount,
      method: payment.method,
      provider: payment.provider,
      status: payment.status ?? 'COMPLETED',
      receiptNumber: `T3-${Math.random().toString(36).slice(2, 10)}`,
    },
  });
  return { membership, payment: row };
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
  planId = (await prisma.membershipPlan.create({
    data: { name: '1 Month', price: 500, durationDays: 30 },
  })).id;
  admin = await login('admin@test.local');
});

describe('forgot-password delivery honesty', () => {
  it('unknown email: NOT_SENT, no false promise', async () => {
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody-phase3@test.local' });
    expect(res.status).toBe(200);
    expect(res.body.emailSent).toBe(false);
    expect(res.body.emailDelivery.status).toBe('NOT_SENT');
    expect(res.body.emailDelivery.message).toContain('no email was sent');
  });

  it('existing email without a provider: QUEUED_NO_PROVIDER, explicitly not sent', async () => {
    const member = await makeMember('forgot-phase3@test.local');
    const res = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: member.email });
    expect(res.status).toBe(200);
    // No RESEND_API_KEY in tests — same as current production.
    expect(res.body.emailSent).toBe(false);
    expect(res.body.emailDelivery.status).toBe('QUEUED_NO_PROVIDER');
    expect(res.body.emailDelivery.providerConfigured).toBe(false);
    expect(res.body.emailDelivery.message).toContain('not configured');
    expect(res.body.emailDelivery.message).toContain('no email was sent');
    const row = await prisma.emailOutbox.findFirst({ where: { to: member.email } });
    expect(row?.status).toBe('QUEUED_NO_PROVIDER');
  });
});

describe('member personal-data purge', () => {
  it('hard-deletes a member with only sandbox payments, incl. outbox rows', async () => {
    const member = await makeMember('qa-phase3@test.local');
    const { membership } = await membershipWithPayment(member.id, {
      amount: 500, method: 'ONLINE', provider: 'sandbox',
    });
    await prisma.emailOutbox.create({
      data: {
        to: member.email, userId: member.id, subject: 'Reset',
        body: 'link with token', status: 'QUEUED_NO_PROVIDER',
      },
    });
    await prisma.auditLog.create({
      data: {
        actorId: admin.user.id, action: 'MEMBER_UPDATED', entity: 'user',
        entityId: member.id, after: { phone: member.phone },
      },
    });

    const res = await admin.agent
      .delete(`/api/v1/admin/members/${member.id}`)
      .set('x-csrf-token', admin.csrf);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('DELETED');

    expect(await prisma.user.findUnique({ where: { id: member.id } })).toBeNull();
    expect(await prisma.membership.findUnique({ where: { id: membership.id } })).toBeNull();
    expect(await prisma.emailOutbox.count({ where: { to: member.email } })).toBe(0);
    const search = await admin.agent.get(`/api/v1/admin/members?q=${member.email}`);
    expect(search.body.total).toBe(0);
    const purgeLog = await prisma.auditLog.findFirst({
      where: { action: 'MEMBER_PURGED', entityId: member.id },
    });
    expect(purgeLog).toBeTruthy();
    expect(JSON.stringify(purgeLog)).not.toContain(member.email);
    expect(JSON.stringify(purgeLog)).not.toContain(member.phone);
  });

  it('anonymizes a member with real payments and keeps the financial record', async () => {
    const member = await makeMember('real-phase3@test.local');
    const { payment } = await membershipWithPayment(member.id, { amount: 500, method: 'CASH' });
    await prisma.emailOutbox.create({
      data: {
        to: member.email, userId: member.id, subject: 'Receipt',
        body: 'receipt', status: 'QUEUED_NO_PROVIDER',
      },
    });

    const res = await admin.agent
      .delete(`/api/v1/admin/members/${member.id}`)
      .set('x-csrf-token', admin.csrf);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('ANONYMIZED');

    const row = await prisma.user.findUnique({ where: { id: member.id } });
    expect(row?.name).toBe('Deleted member');
    expect(row?.email).toBe(`deleted-${member.id}@removed.local`);
    expect(row?.phone).toBeNull();
    expect(row?.status).toBe('SUSPENDED');
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toBeTruthy();
    expect(await prisma.emailOutbox.count({ where: { to: member.email } })).toBe(0);
    const search = await admin.agent.get(`/api/v1/admin/members?q=${member.email}`);
    expect(search.body.total).toBe(0);
  });

  it('refuses to purge non-members and non-admins', async () => {
    const res = await admin.agent
      .delete(`/api/v1/admin/members/${trainerId}`)
      .set('x-csrf-token', admin.csrf);
    expect(res.status).toBe(404);

    const member = await makeMember('actor-phase3@test.local');
    const asMember = await login(member.email);
    const forbidden = await asMember.agent
      .delete(`/api/v1/admin/members/${member.id}`)
      .set('x-csrf-token', asMember.csrf);
    expect(forbidden.status).toBe(403);
  });
});

describe('aggregated reports and lists (N+1 replacements)', () => {
  it('revenue report aggregates gross/refunds/outstanding correctly', async () => {
    const member = await makeMember('revenue-phase3@test.local');
    // Open membership paid 200 of 500 in cash => 300 outstanding.
    const { payment } = await membershipWithPayment(member.id, { amount: 200, method: 'CASH' });
    await prisma.refund.create({
      data: { paymentId: payment.id, amount: 50, reason: 'test', createdById: admin.user.id },
    });
    // A failed online payment must never count as revenue.
    await membershipWithPayment(
      member.id,
      { amount: 500, method: 'ONLINE', provider: 'sandbox', status: 'FAILED' },
      'PENDING_PAYMENT',
    );

    const res = await admin.agent.get('/api/v1/admin/reports/revenue');
    expect(res.status).toBe(200);
    // Gross includes the earlier anonymized member's 500 cash payment.
    expect(Number(res.body.data.gross)).toBe(700);
    expect(Number(res.body.data.refunds)).toBe(50);
    expect(Number(res.body.data.net)).toBe(650);
    // Outstanding: 500-0 (anonymized, paid 500 => 0) + 500-(200-50)=350
    // + 500-0 pending = 850.
    expect(Number(res.body.data.outstanding)).toBe(850);
    expect(res.body.data.payments).toBe(2);
  });

  it('member membership list computes paid/outstanding without per-row queries', async () => {
    const asMember = await login('revenue-phase3@test.local');
    const res = await asMember.agent.get('/api/v1/member/membership');
    expect(res.status).toBe(200);
    const active = res.body.data.find((m: { status: string }) => m.status === 'ACTIVE');
    expect(Number(active.paidTotal)).toBe(150);
    expect(Number(active.outstanding)).toBe(350);
  });

  it('class counts come from one groupBy for admin and public lists', async () => {
    const member = await makeMember('class-phase3@test.local');
    const groupClass = await prisma.groupClass.create({
      data: {
        name: 'Phase3 HIIT', trainerId,
        startsAt: new Date(Date.now() + DAY), endsAt: new Date(Date.now() + DAY + 3_600_000),
        capacity: 1,
      },
    });
    await prisma.classBooking.createMany({
      data: [
        { classId: groupClass.id, memberId: member.id, status: 'BOOKED' },
        { classId: groupClass.id, memberId: admin.user.id, status: 'WAITLISTED', position: 1 },
      ],
    });
    const adminRes = await admin.agent.get('/api/v1/admin/classes');
    const row = adminRes.body.data.find((c: { id: string }) => c.id === groupClass.id);
    expect(row.bookedCount).toBe(1);
    expect(row.waitlistCount).toBe(1);

    const publicRes = await request(app).get('/api/v1/public/classes');
    const pub = publicRes.body.data.find((c: { id: string }) => c.id === groupClass.id);
    expect(pub.bookedCount).toBe(1);
    expect(pub.waitlistCount).toBe(1);
    expect(pub.spotsLeft).toBe(0);
  });
});
