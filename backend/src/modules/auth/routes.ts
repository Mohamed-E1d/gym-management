import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from '../../config';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { ApiError, unauthenticated } from '../../lib/errors';
import {
  authenticate,
  createSession,
  destroySession,
  hashToken,
  newToken,
  publicUser,
} from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  clearLoginFailures,
  loginRateLimit,
  recordLoginFailure,
} from '../../middleware/rateLimit';

export const authRouter = Router();

// مفيش تسجيل عام — الحسابات الأدمن بينشئها (docs/PRD.md §4)
const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
}).strict();

authRouter.post(
  '/login',
  loginRateLimit,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      recordLoginFailure(req);
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    if (user.status !== 'ACTIVE') {
      throw new ApiError(403, 'FORBIDDEN', 'Your account is suspended');
    }
    clearLoginFailures(req);
    await createSession(user.id, req, res);
    return res.json({ user: publicUser(user) });
  }),
);

authRouter.post(
  '/logout',
  authenticate,
  asyncHandler(async (req, res) => {
    await destroySession(req, res);
    return res.json({ ok: true });
  }),
);

authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => res.json({ user: publicUser(req.user!) })),
);

const forgotSchema = z.object({ email: z.string().email() }).strict();

authRouter.post(
  '/forgot-password',
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body as z.infer<typeof forgotSchema>;
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    let devToken: string | undefined;
    if (user) {
      const token = newToken();
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      // الإيميل Phase 2 (Resend). لحد ما يتوصل، التوكن بيظهر في التيست بس.
      if (config.nodeEnv === 'test') devToken = token;
    }
    // دايمًا نجاح — عشان محدش يعرف الإيميل مسجل ولا لا
    return res.json({ ok: true, ...(devToken ? { resetToken: devToken } : {}) });
  }),
);

const resetSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8),
}).strict();

authRouter.post(
  '/reset-password',
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as z.infer<typeof resetSchema>;
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new ApiError(400, 'RESET_TOKEN_INVALID', 'Reset link is invalid or expired');
    }
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: await bcrypt.hash(password, 10) },
      }),
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // تغيير كلمة المرور بيقفل كل الجلسات القديمة
      prisma.session.deleteMany({ where: { userId: record.userId } }),
    ]);
    return res.json({ ok: true });
  }),
);

const changeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
}).strict();

authRouter.post(
  '/change-password',
  authenticate,
  validate(changeSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body as z.infer<typeof changeSchema>;
    if (!(await bcrypt.compare(currentPassword, req.user!.passwordHash))) {
      throw unauthenticated('Current password is incorrect');
    }
    await prisma.user.update({
      where: { id: req.user!.id },
      data: { passwordHash: await bcrypt.hash(newPassword, 10) },
    });
    return res.json({ ok: true });
  }),
);
