import { prisma } from '../prisma';
import { cairoToday, daysBetween, formatDate } from '../lib/dates';
import { sendEmail } from '../lib/email';
import { notify } from '../lib/notify';
import { whatsappRenewalUrl } from '../lib/whatsapp';

// تنبيهات تجديد عند 7 و3 و1 يوم قبل الانتهاء. ReminderLog بقيد unique
// (عضوية + أيام + تاريخ) بيمنع تكرار نفس التذكير في نفس اليوم لو
// الـrun اتشغل أكتر من مرة.
export const REMINDER_DAYS = [7, 3, 1];

export async function expiringMemberships(days: number) {
  const today = cairoToday();
  const until = new Date(today.getTime() + days * 86_400_000);
  const memberships = await prisma.membership.findMany({
    where: { status: 'ACTIVE', endDate: { gte: today, lte: until } },
    include: {
      member: { select: { id: true, name: true, email: true, phone: true } },
      plan: true,
    },
    orderBy: { endDate: 'asc' },
  });
  return memberships.map((m) => ({
    ...m,
    daysLeft: daysBetween(today, m.endDate),
    endDateDisplay: formatDate(m.endDate),
    whatsappUrl: whatsappRenewalUrl(m.member.phone, m.member.name, m.endDate),
  }));
}

export async function runRenewalReminders() {
  const today = cairoToday();
  const candidates = await expiringMemberships(7);
  const due = candidates.filter((m) => REMINDER_DAYS.includes(m.daysLeft));
  let created = 0;
  let skipped = 0;
  const reminders = [];

  for (const m of due) {
    const existing = await prisma.reminderLog.findUnique({
      where: {
        membershipId_daysBefore_reminderDate: {
          membershipId: m.id,
          daysBefore: m.daysLeft,
          reminderDate: today,
        },
      },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    await prisma.reminderLog.create({
      data: { membershipId: m.id, daysBefore: m.daysLeft, reminderDate: today },
    });
    const when = m.daysLeft === 1 ? 'tomorrow' : `in ${m.daysLeft} days`;
    await notify(
      m.memberId,
      'MEMBERSHIP_EXPIRING',
      'Your membership is ending soon',
      `Your ${m.plan.name} membership ends ${when} (${m.endDateDisplay}). Renew to keep training.`,
      'membership',
      m.id,
    );
    const email = await sendEmail({
      to: m.member.email,
      userId: m.memberId,
      subject: 'Your IRON HOUSE membership is ending soon',
      body:
        `Hi ${m.member.name},\n\nYour ${m.plan.name} membership ends ${when} ` +
        `(${m.endDateDisplay}). Renew at the gym or reply to this email to keep training strong.\n\nIRON HOUSE`,
      dedupeKey: `renewal:${m.id}:${m.daysLeft}:${today.toISOString().slice(0, 10)}`,
    });
    created += 1;
    reminders.push({
      membershipId: m.id,
      memberId: m.memberId,
      memberName: m.member.name,
      phone: m.member.phone,
      daysLeft: m.daysLeft,
      endDate: m.endDate,
      endDateDisplay: m.endDateDisplay,
      whatsappUrl: m.whatsappUrl,
      emailStatus: email.status,
    });
  }
  return { created, skipped, reminders };
}
