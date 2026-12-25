'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';

const menu = [
  { href: '/trainer', label: 'Dashboard', labelKey: 'menu.dashboard' },
  { href: '/trainer/clients', label: 'My clients', labelKey: 'menu.myClients' },
  { href: '/trainer/schedule', label: 'Schedule', labelKey: 'menu.schedule' },
  { href: '/trainer/sessions', label: 'Sessions', labelKey: 'menu.sessions' },
  { href: '/trainer/availability', label: 'Availability', labelKey: 'menu.availability' },
  { href: '/trainer/earnings', label: 'Earnings', labelKey: 'menu.earnings' },
  { href: '/trainer/profile', label: 'Profile', labelKey: 'menu.profile' },
];

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell role="TRAINER" menu={menu}>
      {children}
    </DashboardShell>
  );
}
