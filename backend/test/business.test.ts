import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import {
  commissionAmount,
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
});
