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

// حد طلبات استعادة كلمة المرور: 5 طلبات في الساعة لنفس الـIP+الإيميل.
// الرد بيقول صراحةً حالة الإرسال (SENT / QUEUED_NO_PROVIDER / NOT_SENT)،
// فالحد ده بيقلل إساءة استخدام كشف وجود الحساب وإغراق الإيميلات.
const FORGOT_WINDOW_MS = 60 * 60_000;
const FORGOT_MAX = 5;
const forgotAttempts = new Map<string, { count: number; firstAt: number }>();

export function forgotPasswordRateLimit(req: Request, _res: Response, next: NextFunction) {
  const now = Date.now();
  const k = key(req);
  const entry = forgotAttempts.get(k);
  if (!entry || now - entry.firstAt > FORGOT_WINDOW_MS) {
    forgotAttempts.set(k, { count: 1, firstAt: now });
    return next();
  }
  entry.count += 1;
  if (entry.count > FORGOT_MAX) {
    return next(new ApiError(429, 'RATE_LIMITED', 'Too many password reset requests. Try again later.'));
  }
  return next();
}

// حد إنشاء الحسابات العامة: 10 حسابات في الساعة من نفس الـIP
const SIGNUP_WINDOW_MS = 60 * 60_000;
const SIGNUP_MAX = 10;
const signups = new Map<string, { count: number; firstAt: number }>();

export function signupRateLimit(req: Request, _res: Response, next: NextFunction) {
  const now = Date.now();
  const entry = signups.get(req.ip || 'unknown');
  if (!entry || now - entry.firstAt > SIGNUP_WINDOW_MS) {
    signups.set(req.ip || 'unknown', { count: 1, firstAt: now });
    return next();
  }
  entry.count += 1;
  if (entry.count > SIGNUP_MAX) {
    return next(new ApiError(429, 'RATE_LIMITED', 'Too many sign-ups from this network. Try again later.'));
  }
  return next();
}
