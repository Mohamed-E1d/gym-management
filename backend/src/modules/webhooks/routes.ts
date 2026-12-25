import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { z } from 'zod';
import { config } from '../../config';
import { asyncHandler } from '../../lib/http';
import { ApiError } from '../../lib/errors';
import { validate } from '../../middleware/validate';
import { processPaymentResult } from '../../services/payments';

export const webhooksRouter = Router();

// Webhook الدفع: بدون auth/CSRF (البوابة هي اللي بتنده)، والحماية
// بتوقيع HMAC على الـbody الخام لو PAYMENT_WEBHOOK_SECRET مضبوط.
// من غير سر: بيشتغل في وضع الـsandbox/الديـمو بس — في الإنتاج من غير
// سر وتفعيل صريح للـsandbox بيترفض، عشان محدش يفعّل عضويته ببلاش.
const webhookSchema = z
  .object({
    paymentId: z.string().uuid().optional(),
    providerRef: z.string().min(1).optional(),
    status: z.enum(['success', 'failed']),
  })
  .strict()
  .refine((d) => Boolean(d.paymentId) !== Boolean(d.providerRef), {
    message: 'Send exactly one of paymentId or providerRef',
  });

function verifySignature(req: Request): boolean {
  const secret = config.paymentWebhookSecret;
  if (!secret) return config.sandboxPaymentsEnabled;
  const header = req.headers['x-webhook-signature'];
  if (typeof header !== 'string') return false;
  const provided = header.startsWith('sha256=') ? header.slice(7) : header;
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!raw) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

webhooksRouter.post(
  '/payment',
  validate(webhookSchema),
  asyncHandler(async (req, res) => {
    if (!verifySignature(req)) {
      throw new ApiError(401, 'WEBHOOK_SIGNATURE_INVALID', 'Invalid webhook signature');
    }
    const { paymentId, providerRef, status } = req.body as z.infer<typeof webhookSchema>;
    const result = await processPaymentResult({ paymentId, providerRef, status });
    return res.json({
      ok: true,
      paymentId: result.payment.id,
      status: result.payment.status,
      alreadyProcessed: result.alreadyProcessed,
    });
  }),
);
