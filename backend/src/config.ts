import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  // عنوان الفرونت العام — بيتبني عليه رابط استعادة كلمة المرور في الإيميل
  appUrl: (process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, ''),
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  sessionCookie: 'iron_session',
  csrfCookie: 'iron_csrf',
  sessionDays: 7,
  // منع مسحة QR مكررة بسرعة تقلب دخول/خروج بالغلط (ثواني).
  qrScanDebounceSeconds: (() => {
    const value = Number(process.env.QR_SCAN_DEBOUNCE_SECONDS || 120);
    return Number.isFinite(value) ? Math.max(0, value) : 120;
  })(),
  // إيميل: من غير المفتاح الرسائل بتتخزن QUEUED_NO_PROVIDER (lib/email.ts)
  resendApiKey: process.env.RESEND_API_KEY || null,
  emailFrom: process.env.EMAIL_FROM || 'IRON HOUSE <onboarding@resend.dev>',
  // دفع: sandbox للديـمو بس. Paymob/Fawry الحقيقي يحتاج حساب تاجر ومفاتيحه.
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || null,
  // محاكاة الدفع (simulate + webhook من غير توقيع) شغالة بره الإنتاج،
  // وفي الإنتاج لازم تتفعّل صراحةً للديـمو — وإلا أي حد يدفع لنفسه ببلاش.
  sandboxPaymentsEnabled:
    process.env.SANDBOX_PAYMENTS_ENABLED === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.SANDBOX_PAYMENTS_ENABLED !== 'false'),
};
