import { config } from '../config';
import { prisma } from '../prisma';

// خدمة الإيميل: Resend لو RESEND_API_KEY موجود، غير كده الرسالة
// بتتسجل في EmailOutbox بحالة QUEUED_NO_PROVIDER — عمرنا ما ندّعي
// إرسال ما حصلش. الفشل هنا ما يبوّظش العملية الأساسية (دفع مثلًا).
export type EmailResult = {
  status: 'SENT' | 'QUEUED_NO_PROVIDER' | 'FAILED';
  outboxId: string | null;
  deduplicated: boolean;
};

export async function sendEmail(input: {
  to: string;
  subject: string;
  body: string;
  userId?: string;
  dedupeKey?: string;
}): Promise<EmailResult> {
  try {
    if (input.dedupeKey) {
      const existing = await prisma.emailOutbox.findUnique({
        where: { dedupeKey: input.dedupeKey },
      });
      if (existing) {
        return { status: existing.status, outboxId: existing.id, deduplicated: true };
      }
    }

    if (!config.resendApiKey) {
      const row = await prisma.emailOutbox.create({
        data: {
          to: input.to,
          subject: input.subject,
          body: input.body,
          status: 'QUEUED_NO_PROVIDER',
          userId: input.userId,
          dedupeKey: input.dedupeKey,
        },
      });
      return { status: row.status, outboxId: row.id, deduplicated: false };
    }

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [input.to],
        subject: input.subject,
        text: input.body,
      }),
    });
    const payload = (await response.json().catch(() => ({}))) as { id?: string };
    const row = await prisma.emailOutbox.create({
      data: {
        to: input.to,
        subject: input.subject,
        body: input.body,
        status: response.ok ? 'SENT' : 'FAILED',
        userId: input.userId,
        dedupeKey: input.dedupeKey,
        providerId: payload.id ?? null,
        sentAt: response.ok ? new Date() : null,
      },
    });
    return { status: row.status, outboxId: row.id, deduplicated: false };
  } catch (err) {
    // سباق dedupeKey أو عطل شبكة: نسجل ونكمّل من غير ما نوقع الطلب
    console.error('sendEmail failed', err);
    return { status: 'FAILED', outboxId: null, deduplicated: false };
  }
}
