'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Button } from './ui/button';
import { useLocale } from '@/lib/i18n';

// دارك مود من أول إصدار — بيبدل كلاس .dark والتوكنز بتتغير
export function ThemeToggle() {
  const { t } = useLocale();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains('dark'));
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle('dark', next);
    localStorage.setItem('iron-theme', next ? 'dark' : 'light');
  }

  return (
    <Button variant="ghost" onClick={toggle} aria-label={t('app.toggleDarkMode')} className="min-w-11 px-3">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  );
}
