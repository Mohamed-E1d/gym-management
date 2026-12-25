import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// cn بتاعة shadcn/ui: بتدمج كلاسات Tailwind من غير تعارض
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
