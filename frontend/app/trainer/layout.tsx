'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';

const menu = [
  { href: '/trainer', label: 'Dashboard' },
  { href: '/trainer/clients', label: 'My clients' },
  { href: '/trainer/schedule', label: 'Schedule' },
  { href: '/trainer/sessions', label: 'Sessions' },
  { href: '/trainer/availability', label: 'Availability' },
  { href: '/trainer/earnings', label: 'Earnings' },
  { href: '/trainer/profile', label: 'Profile' },
];

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell role="TRAINER" menu={menu}>
      {children}
    </DashboardShell>
  );
}
