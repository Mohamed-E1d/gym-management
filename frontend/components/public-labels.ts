import { formatNumber } from '@/lib/format';
import type { Locale } from '@/lib/i18n';

/** عناوين عربية للبيانات اللي جاية من الـAPI بالإنجليزي (أسماء باقات/مدربين/
 *  تخصصات/كلاسات). في العربي بنشتق العنوان من البيانات نفسها (المدة، عدد
 *  الحصص) أو من خريطة للأسماء المعروفة، وفي الإنجليزي بنعرض الاسم زي ما هو. */
export type Translate = (key: string, vars?: Record<string, string | number>) => string;

export function durationLabel(durationDays: number, t: Translate): string {
  const months = Math.round(durationDays / 30);
  if (durationDays % 30 !== 0 || months < 1) return `${formatNumber(durationDays)} ${t('common.days')}`;
  if (months === 1) return t('common.monthOne');
  if (months === 2) return t('common.monthTwo');
  if (months <= 10) return t('common.monthsFew', { count: formatNumber(months) });
  return t('common.monthsMany', { count: formatNumber(months) });
}

export function planTitle(
  plan: { name: string; durationDays: number; isFamily?: boolean },
  t: Translate,
  locale: Locale,
): string {
  if (locale !== 'ar') return plan.name;
  const duration = durationLabel(plan.durationDays, t);
  return plan.isFamily ? `${t('common.familyPlan')} — ${duration}` : duration;
}

export function packageTitle(
  pkg: { name: string; sessionCount: number },
  t: Translate,
  locale: Locale,
): string {
  if (locale !== 'ar') return pkg.name;
  if (pkg.sessionCount === 4) return t('home.pkgStarter');
  if (pkg.sessionCount === 8) return t('home.pkgProgress');
  if (pkg.sessionCount === 12) return t('home.pkgTransform');
  return t('home.pkgSessions', { count: formatNumber(pkg.sessionCount) });
}

const TRAINER_NAMES_AR: Record<string, string> = {
  'Karim Adel': 'كريم عادل',
  'Sara Nabil': 'سارة نبيل',
  'Omar Fathy': 'عمر فتحي',
};

export function trainerDisplayName(name: string, locale: Locale): string {
  return locale === 'ar' ? (TRAINER_NAMES_AR[name] ?? name) : name;
}

const SPECIALIZATIONS_AR: Record<string, string> = {
  'Strength & Conditioning': 'قوة ولياقة بدنية',
  'Weight Loss & Mobility': 'إنقاص وزن وحركة',
  Bodybuilding: 'كمال أجسام',
};

export function specializationLabel(specialization: string | undefined, locale: Locale): string {
  if (!specialization) return '';
  return locale === 'ar' ? (SPECIALIZATIONS_AR[specialization] ?? specialization) : specialization;
}

const CERTIFICATIONS_AR: Record<string, string> = {
  'Certified Personal Trainer': 'مدرب شخصي معتمد',
};

export function certificationLabel(certifications: string | undefined, locale: Locale): string {
  if (!certifications) return '—';
  return locale === 'ar' ? (CERTIFICATIONS_AR[certifications] ?? certifications) : certifications;
}

const CLASS_NAMES_AR: Record<string, string> = {
  'Sunrise HIIT': 'هيت الصباح',
  'Strength Foundations': 'أساسيات القوة',
  'Mobility & Core': 'حركة وكور',
};

export function classDisplayName(name: string, locale: Locale): string {
  return locale === 'ar' ? (CLASS_NAMES_AR[name] ?? name) : name;
}

/** سيرة المدرب: لو النص اللي جاي من الـAPI إنجليزي والواجهة عربي، بنبني
 *  سيرة عربية حقيقية من التخصص وسنين الخبرة بدل عرض الإنجليزي زي ما هو. */
export function trainerBioText(
  trainer: { specialization?: string; experienceYears: number; bio?: string },
  t: Translate,
  locale: Locale,
): string {
  const bio = trainer.bio?.trim();
  const bioIsLatin = !!bio && !/[؀-ۿ]/.test(bio);
  if (locale === 'ar' && (!bio || bioIsLatin)) {
    return t('home.coachBio', {
      specialization: specializationLabel(trainer.specialization, locale),
      years: formatNumber(trainer.experienceYears),
    });
  }
  return bio ?? '';
}

/** صورة ثابتة لكل مدرب (نفس الصورة في القائمة وصفحة المدرب) من صور الجيم. */
export const TRAINER_PHOTOS = ['/images/class.jpg', '/images/pt.jpg', '/images/boxing.jpg', '/images/hero.jpg'];

export function trainerPhotoFor(name: string): string {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TRAINER_PHOTOS[hash % TRAINER_PHOTOS.length];
}
