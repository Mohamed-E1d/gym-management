import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { ApiError } from '../lib/errors';
import { parseCookies } from '../lib/http';

// CSRF double-submit: الفرونت يقرأ كوكي iron_csrf ويبعت قيمتها في
// هيدر x-csrf-token. موقع تاني يقدر يبعت الكوكيز تلقائيًا لكن ما يقدرش
// يقرأ الكوكي ولا يحط الهيدر، فالطلب المزوّر بيترفض.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// نقاط الدخول العامة مستثناة (لسه مفيش جلسة) وSameSite=Lax بيغطيها
const EXEMPT = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/signup',
  '/api/v1/auth/forgot-password',
  '/api/v1/auth/reset-password',
  // webhook الدفع: مفيش جلسة، والتحقق بتوقيع HMAC بدل CSRF
  '/api/v1/webhooks/payment',
]);

export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method) || EXEMPT.has(req.path)) return next();
  // من غير جلسة مفيش حاجة تتزوّر أصلًا — الـauth هيرفض الطلب
  if (!parseCookies(req)[config.sessionCookie]) return next();
  const cookieToken = parseCookies(req)[config.csrfCookie];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    return next(new ApiError(403, 'CSRF_TOKEN_INVALID', 'Missing or invalid CSRF token'));
  }
  return next();
}
