'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';

const menu = [
  { href: '/member', label: 'Dashboard', labelKey: 'menu.dashboard' },
  { href: '/member/profile', label: 'Profile', labelKey: 'menu.profile' },
  { href: '/member/membership', label: 'Membership', labelKey: 'menu.membership' },
  { href: '/member/pt', label: 'Personal training', labelKey: 'menu.personalTraining' },
  { href: '/member/pt/trainers', label: 'Coaches & packages', labelKey: 'menu.coachesPackages' },
  { href: '/member/pt/sessions', label: 'My sessions', labelKey: 'menu.mySessions' },
  { href: '/member/classes', label: 'Group classes', labelKey: 'menu.classes' },
  { href: '/member/attendance', label: 'Attendance', labelKey: 'menu.attendance' },
  { href: '/member/payments', label: 'Payments', labelKey: 'menu.payments' },
];

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell role="MEMBER" menu={menu}>
      {children}
    </DashboardShell>
  );
}
