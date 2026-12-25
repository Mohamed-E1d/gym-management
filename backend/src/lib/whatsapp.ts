import { formatDate } from './dates';

// واتساب: بنبني رابط wa.me بس — الأدمن يضغط ويبعت بنفسه.
// مفيش إرسال آلي (ده يحتاج WhatsApp Business API وحساب معتمد).
export function normalizePhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `20${digits.slice(1)}`; // رقم مصري محلي
  if (digits.length < 10) return null;
  return digits;
}

export function whatsappRenewalUrl(
  phone: string | null | undefined,
  memberName: string,
  endDate: Date,
): string | null {
  const number = normalizePhone(phone);
  if (!number) return null;
  const message =
    `Hi ${memberName}, this is IRON HOUSE. Your membership ends on ${formatDate(endDate)}. ` +
    'Reply here to renew and keep training strong!';
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
