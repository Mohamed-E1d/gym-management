'use client';

import type { Locale, useLocale } from '@/lib/i18n';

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

// رسائل خطأ جاية من الـAPI بالإنجليزي: نترجم المعروف منها،
// والباقي يظهر برسالة عربي عامة بدل نص إنجليزي في واجهة عربي.
export function errorText(t: Translate, locale: Locale, message: string): string {
  if (locale !== 'ar' || /[؀-ۿ]/.test(message)) return message;
  const key = `errors.${slug(message)}`;
  const text = t(key);
  return text === key ? t('app.genericError') : text;
}
