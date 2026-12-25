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
  forgotPasswordRateLimit,
  loginRateLimit,
  recordLoginFailure,
  signupRateLimit,
} from '../../middleware/rateLimit';
import { audit } from '../../lib/audit';
import { sendEmail } from '../../lib/email';

export const authRouter = Router();

// تسجيل عام للعضو (MEMBER بس) + حسابات الأدمن/المدربين من الأدمن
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
      throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Your account is suspended');
    }
    clearLoginFailures(req);
    await createSession(user.id, req, res);
    return res.json({ user: publicUser(user) });
  }),
);

const signupSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  phone: z.string().min(7),
}).strict();

authRouter.post(
  '/signup',
  signupRateLimit,
  validate(signupSchema),
  asyncHandler(async (req, res) => {
    const { name, email, password, phone } = req.body as z.infer<typeof signupSchema>;
    const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (existing) {
      throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    const user = await prisma.user.create({
      data: {
        name,
        email: email.toLowerCase(),
        phone,
        passwordHash: await bcrypt.hash(password, 10),
        role: 'MEMBER',
      },
    });
    await audit(user.id, 'MEMBER_SIGNUP', 'user', user.id);
    await createSession(user.id, req, res);
    return res.status(201).json({ user: publicUser(user) });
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
  forgotPasswordRateLimit,
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body as z.infer<typeof forgotSchema>;
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    let devToken: string | undefined;
    // الرد بيقول الحقيقة صراحةً: الإيميل اتبعت فعلًا ولا اتخزن في الـoutbox
    // عشان مفيش مزوّد إيميل مهيأ، ولا مفيش حساب أصلًا. مفيش وعد كاذب
    // بـ«تم الإرسال» لما مفيش إرسال حصل (docs/API-CONTRACT.md).
    let status: 'SENT' | 'QUEUED_NO_PROVIDER' | 'FAILED' | 'NOT_SENT' = 'NOT_SENT';
    if (user) {
      const token = newToken();
      await prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });
      // رابط حقيقي على APP_URL — بيتبعت Resend أو يتسجل في الـoutbox
      const result = await sendEmail({
        to: user.email,
        userId: user.id,
        subject: 'Reset your IRON HOUSE password',
        body:
          `Hi ${user.name},\n\nReset your password using this link (valid for 30 minutes):\n` +
          `${config.appUrl}/reset-password?token=${token}\n\n` +
          'If you did not ask for this, ignore this email.\n\nIRON HOUSE',
      });
      status = result.status;
      if (config.nodeEnv === 'test') devToken = token;
    }
    const message =
      status === 'SENT'
        ? 'A password reset email was sent. Check your inbox.'
        : status === 'QUEUED_NO_PROVIDER'
          ? 'Email sending is not configured on this server, so no email was sent. ' +
            'The reset link was stored in the email outbox only. Please contact the gym to reset your password.'
          : status === 'FAILED'
            ? 'The password reset email could not be sent. Please contact the gym to reset your password.'
            : 'No account exists with this email, so no email was sent.';
    return res.json({
      ok: true,
      emailSent: status === 'SENT',
      emailDelivery: {
        status,
        providerConfigured: Boolean(config.resendApiKey),
        message,
      },
      ...(devToken ? { resetToken: devToken } : {}),
    });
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
    await audit(req.user!.id, 'PASSWORD_CHANGED', 'user', req.user!.id);
    return res.json({ ok: true });
  }),
);
