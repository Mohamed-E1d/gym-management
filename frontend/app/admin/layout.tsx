'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';

const menu = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/members', label: 'Members' },
  { href: '/admin/trainers', label: 'Trainers' },
  { href: '/admin/membership-plans', label: 'Membership plans' },
  { href: '/admin/memberships', label: 'Memberships' },
  { href: '/admin/pt-packages', label: 'PT packages' },
  { href: '/admin/pt-enrollments', label: 'PT enrollments' },
  { href: '/admin/sessions', label: 'PT sessions' },
  { href: '/admin/attendance', label: 'Attendance' },
  { href: '/admin/payments', label: 'Payments' },
  { href: '/admin/commissions', label: 'Commissions' },
  { href: '/admin/payouts', label: 'Payouts' },
  { href: '/admin/reports', label: 'Reports' },
  { href: '/admin/audit-logs', label: 'Audit logs' },
  { href: '/admin/settings', label: 'Settings' },
];

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <DashboardShell role="ADMIN" menu={menu}>
      {children}
    </DashboardShell>
  );
}
