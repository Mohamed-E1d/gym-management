'use client';

import type { ReactNode } from 'react';
import { DashboardShell } from '@/components/dashboard-shell';
import { useLocale } from '@/lib/i18n';

const menu = [
  { href: '/admin', label: 'Dashboard', labelKey: 'menu.dashboard' },
  { href: '/admin/members', label: 'Members', labelKey: 'menu.members' },
  { href: '/admin/trainers', label: 'Trainers', labelKey: 'menu.trainers' },
  { href: '/admin/membership-plans', label: 'Membership plans', labelKey: 'menu.membershipPlans' },
  { href: '/admin/memberships', label: 'Memberships', labelKey: 'menu.memberships' },
  { href: '/admin/pt-packages', label: 'PT packages', labelKey: 'menu.ptPackages' },
  { href: '/admin/pt-enrollments', label: 'PT enrollments', labelKey: 'menu.ptEnrollments' },
  { href: '/admin/sessions', label: 'PT sessions', labelKey: 'menu.ptSessions' },
  { href: '/admin/classes', label: 'Group classes', labelKey: 'menu.classes' },
  { href: '/admin/attendance', label: 'Attendance', labelKey: 'menu.attendance' },
  { href: '/admin/payments', label: 'Payments', labelKey: 'menu.payments' },
  { href: '/admin/commissions', label: 'Commissions', labelKey: 'menu.commissions' },
  { href: '/admin/payouts', label: 'Payouts', labelKey: 'menu.payouts' },
  { href: '/admin/reports', label: 'Reports', labelKey: 'menu.reports' },
  { href: '/admin/audit-logs', label: 'Audit logs', labelKey: 'menu.auditLogs' },
  { href: '/admin/settings', label: 'Settings', labelKey: 'menu.settings' },
];

export default function Layout({ children }: { children: ReactNode }) {
  const { locale } = useLocale();
  const items = [
    menu[0],
    { href: '/admin/reception', label: locale === 'ar' ? 'الاستقبال' : 'Reception' },
    ...menu.slice(1),
  ];
  return (
    <DashboardShell role="ADMIN" menu={items}>
      {children}
    </DashboardShell>
  );
}
