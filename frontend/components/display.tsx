'use client';

import type { Locale, useLocale } from '@/lib/i18n';
import { formatDate } from '@/lib/format';

export type Translate = ReturnType<typeof useLocale>['t'];

// عزل اتجاهي للنصوص اللي فيها أرقام/فلوس/تواريخ جوّه جملة عربي،
// عشان ترتيبها ما يتلخبطش (bidi) من غير ما نلمس lib/format.
export function isolate(value: string): string {
  return `⁦${value}⁩`;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// ترجمة قيم الـenums (حالة/طريقة دفع/دور/إجراء تدقيق) للعرض بس؛
// القيمة الأصلية بتفضل زي ما هي في البيانات والـAPI.
export function enumText(t: Translate, value: string | null | undefined): string {
  if (!value) return '—';
  const key = `enum.${value}`;
  const text = t(key);
  if (text !== key) return text;
  const pretty = value.replaceAll('_', ' ').toLowerCase();
  return pretty.charAt(0).toUpperCase() + pretty.slice(1);
}

const COUNT_UNITS: Record<string, string> = {
  session: 'app.sessionsCount',
  sessions: 'app.sessionsCount',
  month: 'app.monthsCount',
  months: 'app.monthsCount',
  day: 'app.daysCount',
  days: 'app.daysCount',
  week: 'app.weeksCount',
  weeks: 'app.weeksCount',
  year: 'app.yearsCount',
  years: 'app.yearsCount',
};

// ترجمة أسماء البيانات المعروفة (خطط/باقات/كلاسات/تخصصات) للعرض بس.
// الاسم اللي مش معروف بيظهر زي ما هو، لأنه ممكن يكون اسم مكتوب يدويًا.
export function dataName(t: Translate, name: string | null | undefined): string {
  if (!name) return '';
  const trimmed = name.trim();
  const counted = trimmed.match(/^(\d+)\s*-?\s*(sessions?|months?|days?|weeks?|years?)$/i);
  if (counted) return t(COUNT_UNITS[counted[2].toLowerCase()], { v0: counted[1] });
  const direct = t(`data.${slug(trimmed)}`);
  if (direct !== `data.${slug(trimmed)}`) return direct;
  const timed = trimmed.match(/^(morning|evening)\s+(.+)$/i);
  if (timed) {
    const rest = dataName(t, timed[2]);
    const when = t(`data.${timed[1].toLowerCase()}`);
    return rest === timed[2] ? trimmed : `${rest} ${when}`;
  }
  // أسماء مركبة بشرطة زي «Family — 1 Month» و«PT Starter — 4 sessions»:
  // كل جزء يترجم لوحده (الجزء العددي بيعدي على قاعدة العدد فوق).
  const segments = trimmed.split(/\s*[—–]\s*/);
  if (segments.length > 1) {
    const translated = segments.map((segment) => dataName(t, segment));
    if (translated.some((segment, i) => segment !== segments[i])) return translated.join(' — ');
  }
  const words = trimmed.split(/\s+/);
  if (words.length > 1) {
    const translated = words.map((word) => {
      const text = t(`data.${slug(word)}`);
      return text === `data.${slug(word)}` ? null : text;
    });
    if (translated.every((word) => word !== null)) return translated.join(' ');
  }
  return trimmed;
}

// بيان دفعة جاي من الباك كنص جاهز (statement.label) وغالبًا إنجليزي زي
// «Membership plan — Monthly» أو «PT package …»: نترجم العبارات المعروفة
// وأسماء الخطط/الباقات في الوضع العربي، وأي تاريخ ISO جوه النص يتعرض
// DD/MM/YYYY في اللغتين. الأسماء غير المعروفة (مكتوبة يدويًا) تفضل زي ما هي.
const STATEMENT_PHRASES: [RegExp, string][] = [
  [/\bmembership renewal\b/gi, 'تجديد اشتراك'],
  [/\bmembership plan\b/gi, 'خطة اشتراك'],
  [/\bpersonal training package\b/gi, 'باقة تدريب خاص'],
  [/\bpt package\b/gi, 'باقة تدريب خاص'],
  [/\bpersonal training\b/gi, 'تدريب خاص'],
  [/\bmembership\b/gi, 'عضوية'],
  [/\bpackage\b/gi, 'باقة'],
  [/\bplan\b/gi, 'خطة'],
  [/\bvalid until\b/gi, 'صالحة لحد'],
  [/\bsessions\b/gi, 'حصص'],
  [/\bsession\b/gi, 'حصة'],
  [/\bwith\b/gi, 'مع'],
];

export function statementText(t: Translate, locale: Locale, label: string | null | undefined): string {
  if (!label) return '';
  // تواريخ ISO (2026-12-26 أو بوقت) جوه النص → DD/MM/YYYY
  let text = label.replace(
    /\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?\b/g,
    (iso) => formatDate(iso),
  );
  if (locale !== 'ar') return text;
  for (const [pattern, ar] of STATEMENT_PHRASES) text = text.replace(pattern, ar);
  // كلمات أسماء معروفة باقية (Monthly/Annual/…) تترجم من data.* لو موجودة
  text = text.replace(/[A-Za-z][A-Za-z&-]*/g, (word) => {
    if (word === 'PT' || word === 'EGP') return word;
    const translated = t(`data.${slug(word)}`);
    return translated === `data.${slug(word)}` ? word : translated;
  });
  return text;
}

// رسائل خطأ جاية من الـAPI بالإنجليزي: نترجم المعروف منها،
// والباقي يظهر برسالة عربي عامة بدل نص إنجليزي في واجهة عربي.
export function errorText(t: Translate, locale: Locale, message: string): string {
  if (locale !== 'ar' || /[؀-ۿ]/.test(message)) return message;
  const key = `errors.${slug(message)}`;
  const text = t(key);
  return text === key ? t('app.genericError') : text;
}
