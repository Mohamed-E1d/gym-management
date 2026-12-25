'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';

const menu = [
  { href: '/member', label: 'Dashboard' },
  { href: '/member/profile', label: 'Profile' },
  { href: '/member/membership', label: 'Membership' },
  { href: '/member/pt', label: 'Personal training' },
  { href: '/member/pt/trainers', label: 'Coaches & packages' },
  { href: '/member/pt/sessions', label: 'My sessions' },
  { href: '/member/attendance', label: 'Attendance' },
  { href: '/member/payments', label: 'Payments' },
];

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell role="MEMBER" menu={menu}>
      {children}
    </DashboardShell>
  );
}
