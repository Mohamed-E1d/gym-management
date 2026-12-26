import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  commissionAmount,
  effectiveMembershipStatus,
  isMembershipActive,
  memberCancelOutcome,
  ptPackagePrice,
  renewalWindow,
} from '../src/lib/business';

const d = (n: number) => new Prisma.Decimal(n);

describe('business rules (pure)', () => {
  it('PT price = session price x count x (1 - discount)', () => {
    expect(ptPackagePrice(d(300), 8, d(10)).toString()).toBe('2160');
    expect(ptPackagePrice(d(250), 4, d(0)).toString()).toBe('1000');
  });

  it('commission is a percent of the session price snapshot', () => {
    expect(commissionAmount(d(300), d(40)).toString()).toBe('120');
  });

  it('cancel >12h refunds, late cancel deducts', () => {
    const start = new Date('2026-01-10T15:00:00Z');
    expect(memberCancelOutcome(start, new Date('2026-01-09T15:00:00Z'))).toBe('REFUNDED');
    expect(memberCancelOutcome(start, new Date('2026-01-10T10:00:00Z'))).toBe('DEDUCTED');
  });

  it('renewal starts the day after current membership ends', () => {
    const { startDate, endDate } = renewalWindow(new Date('2026-01-31T00:00:00Z'), 30);
    expect(startDate.toISOString().slice(0, 10)).toBe('2026-02-01');
    expect(endDate.toISOString().slice(0, 10)).toBe('2026-03-02');
  });

  it('membership validity checks dates, not status alone', () => {
    const m = {
      status: 'ACTIVE',
      startDate: new Date('2026-01-01T00:00:00Z'),
      endDate: new Date('2026-01-30T00:00:00Z'),
    };
    expect(isMembershipActive(m, new Date('2026-01-15T12:00:00Z'))).toBe(true);
    expect(isMembershipActive(m, new Date('2026-02-15T12:00:00Z'))).toBe(false);
  });

  it('effective status derives from dates for ACTIVE/EXPIRED rows', () => {
    const now = new Date('2026-01-15T12:00:00Z');
    const window = {
      startDate: new Date('2025-10-07T00:00:00Z'),
      endDate: new Date('2026-04-03T00:00:00Z'), // لسه 78 يوم
    };
    // مخزنة EXPIRED ولسه سارية بالتاريخ (حالة Demo Member 15)
    expect(effectiveMembershipStatus({ status: 'EXPIRED', ...window }, now)).toBe('ACTIVE');
    expect(isMembershipActive({ status: 'EXPIRED', ...window }, now)).toBe(true);
    // مخزنة ACTIVE وعدّت تاريخها
    expect(effectiveMembershipStatus(
      { status: 'ACTIVE', startDate: window.startDate, endDate: new Date('2026-01-10T00:00:00Z') },
      now,
    )).toBe('EXPIRED');
    // لسه ما بدأتش
    expect(effectiveMembershipStatus(
      { status: 'ACTIVE', startDate: new Date('2026-02-01T00:00:00Z'), endDate: window.endDate },
      now,
    )).toBe('NOT_STARTED');
    // الحالات الصريحة التواريخ ما تلغيهاش
    expect(effectiveMembershipStatus({ status: 'FROZEN', ...window }, now)).toBe('FROZEN');
    expect(effectiveMembershipStatus({ status: 'PENDING_PAYMENT', ...window }, now))
      .toBe('PENDING_PAYMENT');
    expect(effectiveMembershipStatus({ status: 'CANCELLED', ...window }, now)).toBe('CANCELLED');
  });
});
