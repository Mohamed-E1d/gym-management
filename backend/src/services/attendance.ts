import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { audit } from '../lib/audit';
import { config } from '../config';
import { ApiError, conflict, notFound } from '../lib/errors';
import { assertMembershipEligible, membershipEligibility } from './memberships';

export type AttendanceDirection = 'CHECK_IN' | 'CHECK_OUT';
export type ScanDirection = 'AUTO' | AttendanceDirection;

function memberSummary(member: { id: string; name: string; status?: string }) {
  return { id: member.id, name: member.name, ...(member.status ? { status: member.status } : {}) };
}

// العضو الموقوف يترفض بنفس الكود والرسالة في كل مسارات الدخول
// (dropdown يدوي وQR) — الفرونت بيترجم MEMBER_SUSPENDED لرسالة واضحة،
// فما ينفعش مسار يقول السبب ومسار تاني يرجع خطأ عام أو يعدّيه خروج.
function memberSuspendedError(
  member: { id: string; name: string; status: string },
  currentlyIn: boolean,
  attendance?: unknown,
) {
  return new ApiError(403, 'MEMBER_SUSPENDED', 'This member account is suspended', {
    member: memberSummary(member),
    direction: 'CHECK_IN',
    currentlyIn,
    ...(attendance ? { attendance } : {}),
  });
}

function scanResult(
  action: 'CHECKED_IN' | 'CHECKED_OUT',
  attendance: { id: string; memberId: string; checkInAt: Date; checkOutAt: Date | null },
  member: { id: string; name: string },
) {
  const direction: AttendanceDirection = action === 'CHECKED_IN' ? 'CHECK_IN' : 'CHECK_OUT';
  return {
    action,
    direction,
    message: action === 'CHECKED_IN'
      ? `${member.name} checked in`
      : `${member.name} checked out`,
    member: memberSummary(member),
    memberName: member.name,
    currentlyIn: action === 'CHECKED_IN',
    data: {
      ...attendance,
      member: memberSummary(member),
      direction,
      currentlyIn: action === 'CHECKED_IN',
    },
    attendance: {
      ...attendance,
      member: memberSummary(member),
      direction,
      currentlyIn: action === 'CHECKED_IN',
    },
  };
}

async function createCheckIn(memberId: string, recordedById: string, viaQr: boolean) {
  const member = await prisma.user.findFirst({ where: { id: memberId, role: 'MEMBER' } });
  if (!member) throw notFound('Member');
  await assertMembershipEligible(member.id);
  try {
    const attendance = await prisma.attendance.create({
      data: { memberId: member.id, recordedById },
    });
    await audit(
      recordedById,
      viaQr ? 'ATTENDANCE_QR_CHECK_IN' : 'ATTENDANCE_CHECK_IN',
      'attendance',
      attendance.id,
      { memberId: member.id },
    );
    return scanResult('CHECKED_IN', attendance, member);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      const open = await prisma.attendance.findFirst({
        where: { memberId: member.id, checkOutAt: null },
        orderBy: { checkInAt: 'desc' },
      });
      throw conflict('ALREADY_CHECKED_IN', `${member.name} is already checked in`, {
        member: memberSummary(member),
        direction: 'CHECK_IN',
        currentlyIn: true,
        attendance: open,
      });
    }
    throw err;
  }
}

export async function manualCheckIn(memberId: string, recordedById: string) {
  const member = await prisma.user.findFirst({ where: { id: memberId, role: 'MEMBER' } });
  if (!member) throw notFound('Member');
  const open = await prisma.attendance.findFirst({
    where: { memberId: member.id, checkOutAt: null },
    orderBy: { checkInAt: 'desc' },
  });
  // الموقوف يترفض بسبب الإيقاف نفسه حتى لو لسه جوه — نفس سلوك QR.
  if (member.status !== 'ACTIVE') {
    throw memberSuspendedError(member, Boolean(open), open ?? undefined);
  }
  if (open) {
    throw conflict('ALREADY_CHECKED_IN', `${member.name} is already checked in`, {
      member: memberSummary(member),
      direction: 'CHECK_IN',
      currentlyIn: true,
      attendance: open,
    });
  }
  return createCheckIn(member.id, recordedById, false);
}

export async function checkOutAttendance(attendanceId: string, recordedById: string) {
  const existing = await prisma.attendance.findUnique({
    where: { id: attendanceId },
    include: { member: { select: { id: true, name: true } } },
  });
  if (!existing) throw notFound('Attendance');
  if (existing.checkOutAt) {
    throw conflict('ALREADY_CHECKED_OUT', `${existing.member.name} is already checked out`, {
      member: memberSummary(existing.member),
      direction: 'CHECK_OUT',
      currentlyIn: false,
      attendance: existing,
    });
  }
  // تحديث مشروط: خروجين متزامنين واحد بس يكسب، التاني ALREADY_CHECKED_OUT.
  const updated = await prisma.attendance.updateMany({
    where: { id: attendanceId, checkOutAt: null },
    data: { checkOutAt: new Date() },
  });
  if (updated.count === 0) {
    throw conflict('ALREADY_CHECKED_OUT', `${existing.member.name} is already checked out`, {
      member: memberSummary(existing.member),
      direction: 'CHECK_OUT',
      currentlyIn: false,
      attendance: existing,
    });
  }
  const attendance = await prisma.attendance.findUniqueOrThrow({ where: { id: attendanceId } });
  await audit(recordedById, 'ATTENDANCE_CHECK_OUT', 'attendance', attendance.id, {
    memberId: attendance.memberId,
  });
  return scanResult('CHECKED_OUT', attendance, existing.member);
}

// مسح QR آمن ضد القلب بالغلط، وبأكواد موحدة مع الدخول اليدوي:
// - العضو جوه واتمسح تاني من غير خروج صريح => ALREADY_CHECKED_IN
//   (نفس كود الـdropdown، الفرونت بيترجمه لرسالة واضحة بدل generic)،
//   وdetails.reason بيفرّق: DUPLICATE_SCAN_TOO_SOON لو لسه داخل من
//   أقل من مهلة المنع، أو CHECKOUT_CONFIRMATION_REQUIRED بعدها.
//   الخروج الصريح يحتاج direction=CHECK_OUT أو confirmCheckOut=true.
// - العضو الموقوف => MEMBER_SUSPENDED زي الـdropdown بالظبط، حتى لو
//   لسه جوه؛ الاستثناء الوحيد خروج صريح عشان يقدر يمشي.
// - AUTO بعد خروج حديث جدًا => DUPLICATE_SCAN_TOO_SOON بدل دخول فوري.
// - direction صريح غلط (CHECK_IN وهو جوه / CHECK_OUT وهو بره) له كود مميز.
export async function scanQrAttendance(input: {
  qrToken: string;
  recordedById: string;
  direction?: ScanDirection;
  confirmCheckOut?: boolean;
}) {
  const member = await prisma.user.findUnique({ where: { qrToken: input.qrToken } });
  if (!member || member.role !== 'MEMBER') {
    throw new ApiError(404, 'QR_NOT_RECOGNIZED', 'This QR code does not belong to a member');
  }
  const direction = input.direction ?? 'AUTO';
  const debounceMs = config.qrScanDebounceSeconds * 1000;
  const now = new Date();
  const open = await prisma.attendance.findFirst({
    where: { memberId: member.id, checkOutAt: null },
    orderBy: { checkInAt: 'desc' },
  });
  const explicitCheckOut = direction === 'CHECK_OUT' || input.confirmCheckOut === true;

  // الموقوف يترفض بسبب الإيقاف قبل أي منطق دخول/خروج تلقائي — قبل
  // كده لو كان جوه، المسحة كانت بتطلع كود تأكيد خروج غير مترجم
  // (generic) أو تخرّجه فعلًا من غير ما السبب يبان.
  if (member.status !== 'ACTIVE' && !explicitCheckOut) {
    throw memberSuspendedError(member, Boolean(open), open ?? undefined);
  }

  if (open) {
    if (direction === 'CHECK_IN') {
      throw conflict('ALREADY_CHECKED_IN', `${member.name} is already checked in`, {
        member: memberSummary(member),
        direction: 'CHECK_IN',
        currentlyIn: true,
        attendance: open,
        reason: 'ALREADY_CHECKED_IN',
        requiresConfirmation: true,
        confirmWith: { direction: 'CHECK_OUT', confirmCheckOut: true },
      });
    }
    const sinceCheckInMs = now.getTime() - open.checkInAt.getTime();
    if (!explicitCheckOut) {
      const tooSoon = sinceCheckInMs < debounceMs;
      throw conflict(
        'ALREADY_CHECKED_IN',
        tooSoon
          ? `${member.name} is already checked in and just entered; this scan was ignored so it does not check them out by mistake`
          : `${member.name} is already checked in; confirm check-out explicitly to check them out`,
        {
          member: memberSummary(member),
          direction: 'CHECK_OUT',
          currentlyIn: true,
          attendance: open,
          reason: tooSoon ? 'DUPLICATE_SCAN_TOO_SOON' : 'CHECKOUT_CONFIRMATION_REQUIRED',
          ...(tooSoon
            ? { retryAfterSeconds: Math.max(1, Math.ceil((debounceMs - sinceCheckInMs) / 1000)) }
            : {}),
          requiresConfirmation: true,
          confirmWith: { direction: 'CHECK_OUT', confirmCheckOut: true },
        },
      );
    }
    const updated = await prisma.attendance.updateMany({
      where: { id: open.id, checkOutAt: null },
      data: { checkOutAt: now },
    });
    if (updated.count === 0) {
      throw conflict('ALREADY_CHECKED_OUT', `${member.name} is already checked out`, {
        member: memberSummary(member),
        direction: 'CHECK_OUT',
        currentlyIn: false,
        attendance: open,
      });
    }
    const attendance = await prisma.attendance.findUniqueOrThrow({ where: { id: open.id } });
    await audit(input.recordedById, 'ATTENDANCE_QR_CHECK_OUT', 'attendance', attendance.id, {
      memberId: member.id,
      explicit: explicitCheckOut,
    });
    return scanResult('CHECKED_OUT', attendance, member);
  }

  if (direction === 'CHECK_OUT') {
    const eligibility = await membershipEligibility(member.id);
    throw conflict('NOT_CHECKED_IN', `${member.name} is not currently checked in`, {
      member: memberSummary(member),
      direction: 'CHECK_OUT',
      currentlyIn: false,
      membershipCode: eligibility.eligible ? null : eligibility.code,
    });
  }

  const latest = await prisma.attendance.findFirst({
    where: { memberId: member.id, checkOutAt: { not: null } },
    orderBy: { checkOutAt: 'desc' },
  });
  if (
    direction === 'AUTO'
    && latest?.checkOutAt
    && now.getTime() - latest.checkOutAt.getTime() < debounceMs
  ) {
    throw conflict(
      'DUPLICATE_SCAN_TOO_SOON',
      `${member.name} just checked out; this scan was ignored so it does not check them back in by mistake`,
      {
        member: memberSummary(member),
        direction: 'CHECK_IN',
        currentlyIn: false,
        attendance: latest,
        reason: 'DUPLICATE_SCAN_TOO_SOON',
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((debounceMs - (now.getTime() - latest.checkOutAt.getTime())) / 1000),
        ),
        requiresConfirmation: true,
        confirmWith: { direction: 'CHECK_IN' },
      },
    );
  }

  return createCheckIn(member.id, input.recordedById, true);
}
