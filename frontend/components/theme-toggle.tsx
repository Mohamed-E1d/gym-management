'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { Button } from './ui/button';

// دارك مود من أول إصدار — بيبدل كلاس .dark والتوكنز بتتغير
export function ThemeToggle() {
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
    <Button variant="ghost" onClick={toggle} aria-label="Toggle dark mode" className="min-w-11 px-3">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </Button>
  );
}
