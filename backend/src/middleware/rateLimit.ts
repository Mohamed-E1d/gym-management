import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../lib/errors';

// حد محاولات تسجيل الدخول: 5 محاولات فاشلة في 15 دقيقة = قفل 15 دقيقة
const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const attempts = new Map<string, { failures: number; firstAt: number; lockedUntil: number }>();

function key(req: Request) {
  const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : '';
  return `${req.ip}:${email}`;
}

export function loginRateLimit(req: Request, _res: Response, next: NextFunction) {
  const entry = attempts.get(key(req));
  if (entry && entry.lockedUntil > Date.now()) {
    return next(new ApiError(429, 'RATE_LIMITED', 'Too many failed attempts. Try again later.'));
  }
  return next();
}

export function recordLoginFailure(req: Request) {
  const k = key(req);
  const now = Date.now();
  const entry = attempts.get(k);
  if (!entry || now - entry.firstAt > WINDOW_MS) {
    attempts.set(k, { failures: 1, firstAt: now, lockedUntil: 0 });
    return;
  }
  entry.failures += 1;
  if (entry.failures >= MAX_FAILURES) entry.lockedUntil = now + WINDOW_MS;
}

export function clearLoginFailures(req: Request) {
  attempts.delete(key(req));
}
