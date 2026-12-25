import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Role, User } from '@prisma/client';
import { config } from '../config';
import { prisma } from '../prisma';
import { ApiError, forbidden, unauthenticated } from '../lib/errors';
import { parseCookies } from '../lib/http';

// جلسات server-side بدل JWT في localStorage:
// التوكن العشوائي بيروح في كوكي HttpOnly (الجافاسكريبت ما تقدرش تقراها)،
// والداتابيز فيها الـhash بتاعه بس، فإلغاء الجلسة = حذف الصف.
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function newToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export async function createSession(userId: string, req: Request, res: Response) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + config.sessionDays * 86_400_000);
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    },
  });
  const cookieBase = {
    httpOnly: true,
    secure: config.isProduction,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: config.sessionDays * 86_400_000,
  };
  res.cookie(config.sessionCookie, token, cookieBase);
  // كوكي الـCSRF مش HttpOnly عشان الفرونت يقراها ويبعتها في هيدر
  res.cookie(config.csrfCookie, newToken(), { ...cookieBase, httpOnly: false });
}

export async function destroySession(req: Request, res: Response) {
  const token = parseCookies(req)[config.sessionCookie];
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  res.clearCookie(config.sessionCookie, { path: '/' });
  res.clearCookie(config.csrfCookie, { path: '/' });
}

// authenticate: مين اللي داخل؟ authorize: مسموح له يعمل ايه؟
// وفوقهم فحص الملكية (ownership) في الـservice — المدرب يشوف عملاءه بس.
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = parseCookies(req)[config.sessionCookie];
    if (!token) throw unauthenticated();
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date()) throw unauthenticated('Session expired');
    if (session.user.status !== 'ACTIVE') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended');
    req.user = session.user;
    req.sessionId = session.id;
    // تحديث lastSeen من غير ما نعطل الطلب — وبحد أقصى مرة كل 15 دقيقة
    // لكل جلسة، بدل كتابة في الداتابيز مع كل request (بتزود زمن كل
    // endpoint مسجل دخول وبتضغط على قاعدة البيانات من غير فايدة).
    if (Date.now() - session.lastSeenAt.getTime() > 15 * 60_000) {
      void prisma.session
        .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
        .catch(() => undefined);
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthenticated());
    if (!roles.includes(req.user.role)) return next(forbidden());
    return next();
  };
}

export function publicUser(user: User) {
  // passwordHash عمره ما يطلع في أي response
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    phone: user.phone,
    assignedTrainerId: user.assignedTrainerId,
  };
}
