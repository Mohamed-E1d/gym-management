import { prisma } from '../prisma';
import { ApiError, conflict, forbidden, notFound } from '../lib/errors';
import { notify } from '../lib/notify';
import { assertMembershipEligible } from './memberships';

// كلاسات جماعية: سعة محدودة، واللي ييجي بعد ما تتملى يدخل قائمة انتظار
// ويترقى تلقائيًا (مع إشعار) لما حد يلغي.

export async function listClasses(memberId?: string) {
  // عدّادات مجمعة + حجوزات العضو نفسه بس، بدل تحميل كل حجوزات كل
  // الكلاسات (صفوف كل الأعضاء) عشان نعدّها في الذاكرة.
  const [classes, counts, myBookings] = await Promise.all([
    prisma.groupClass.findMany({
      where: { isActive: true, startsAt: { gte: new Date() } },
      include: {
        trainer: { include: { user: { select: { name: true } } } },
      },
      orderBy: { startsAt: 'asc' },
    }),
    prisma.classBooking.groupBy({
      by: ['classId', 'status'],
      where: {
        status: { in: ['BOOKED', 'WAITLISTED', 'ATTENDED'] },
        class: { isActive: true, startsAt: { gte: new Date() } },
      },
      _count: true,
    }),
    memberId
      ? prisma.classBooking.findMany({
          where: {
            memberId,
            status: { in: ['BOOKED', 'WAITLISTED', 'ATTENDED'] },
            class: { isActive: true, startsAt: { gte: new Date() } },
          },
          select: { id: true, classId: true, status: true, position: true },
        })
      : Promise.resolve([]),
  ]);
  const countMap = new Map<string, { booked: number; waitlisted: number }>();
  for (const row of counts) {
    const entry = countMap.get(row.classId) ?? { booked: 0, waitlisted: 0 };
    if (row.status === 'WAITLISTED') entry.waitlisted += row._count;
    else entry.booked += row._count;
    countMap.set(row.classId, entry);
  }
  const mineMap = new Map(myBookings.map((b) => [b.classId, b]));
  return classes.map((c) => {
    const bookedCount = countMap.get(c.id)?.booked ?? 0;
    const waitlistCount = countMap.get(c.id)?.waitlisted ?? 0;
    const mine = memberId ? mineMap.get(c.id) : undefined;
    return {
      id: c.id,
      name: c.name,
      trainerId: c.trainerId,
      trainerName: c.trainer.user.name,
      startsAt: c.startsAt,
      endsAt: c.endsAt,
      capacity: c.capacity,
      location: c.location,
      isActive: c.isActive,
      bookedCount,
      waitlistCount,
      spotsLeft: Math.max(0, c.capacity - bookedCount),
      ...(memberId
        ? { myBooking: mine ? { id: mine.id, status: mine.status, position: mine.position } : null }
        : {}),
    };
  });
}

function classSummary(groupClass: {
  id: string; name: string; trainerId: string; startsAt: Date; endsAt: Date;
  capacity: number; location: string | null; isActive: boolean;
}, bookedCount?: number, waitlistCount?: number) {
  return {
    id: groupClass.id,
    name: groupClass.name,
    trainerId: groupClass.trainerId,
    startsAt: groupClass.startsAt,
    endsAt: groupClass.endsAt,
    capacity: groupClass.capacity,
    location: groupClass.location,
    isActive: groupClass.isActive,
    ...(bookedCount === undefined ? {} : {
      bookedCount,
      waitlistCount: waitlistCount ?? 0,
      spotsLeft: Math.max(0, groupClass.capacity - bookedCount),
    }),
  };
}

export async function bookClass(memberId: string, classId: string) {
  await assertMembershipEligible(memberId);
  return prisma.$transaction(async (tx) => {
    // قفل صف الكلاس: حجزين متزامنين على آخر مكان ما يعدّوش السعة
    await tx.$queryRaw`SELECT id FROM group_classes WHERE id = ${classId}::uuid FOR UPDATE`;
    const groupClass = await tx.groupClass.findUnique({ where: { id: classId } });
    if (!groupClass || !groupClass.isActive) throw notFound('Class');
    if (groupClass.startsAt <= new Date()) {
      throw conflict('CLASS_ALREADY_STARTED', 'This class has already started');
    }
    const existing = await tx.classBooking.findUnique({
      where: { classId_memberId: { classId, memberId } },
    });
    if (existing && existing.status !== 'CANCELLED') {
      const member = await tx.user.findUnique({
        where: { id: memberId }, select: { id: true, name: true },
      });
      throw conflict('ALREADY_BOOKED', 'You already have a booking for this class', {
        member,
        booking: { id: existing.id, classId, status: existing.status, position: existing.position },
        class: classSummary(groupClass),
      });
    }
    const bookedCount = await tx.classBooking.count({
      where: { classId, status: { in: ['BOOKED', 'ATTENDED'] } },
    });
    const waitlistCount = await tx.classBooking.count({
      where: { classId, status: 'WAITLISTED' },
    });
    const status = bookedCount < groupClass.capacity ? 'BOOKED' : 'WAITLISTED';
    const position = status === 'WAITLISTED' ? waitlistCount + 1 : null;
    const booking = existing
      ? await tx.classBooking.update({
          where: { id: existing.id },
          data: { status, position },
        })
      : await tx.classBooking.create({ data: { classId, memberId, status, position } });
    const bookedAfter = bookedCount + (status === 'BOOKED' ? 1 : 0);
    const waitlistAfter = waitlistCount + (status === 'WAITLISTED' ? 1 : 0);
    return {
      booking: {
        ...booking,
        class: classSummary(groupClass, bookedAfter, waitlistAfter),
      },
      groupClass,
    };
  });
}

export async function cancelClassBooking(memberId: string, classId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM group_classes WHERE id = ${classId}::uuid FOR UPDATE`;
    const booking = await tx.classBooking.findUnique({
      where: { classId_memberId: { classId, memberId } },
      include: { class: true },
    });
    if (!booking) {
      throw conflict('CLASS_BOOKING_NOT_FOUND', 'You do not have a booking for this class', { classId });
    }
    if (booking.status === 'CANCELLED') {
      throw conflict('CLASS_BOOKING_ALREADY_CANCELLED', 'This class booking was already cancelled', {
        booking: { id: booking.id, classId, status: booking.status },
        class: classSummary(booking.class),
      });
    }
    const wasBooked = booking.status === 'BOOKED' || booking.status === 'ATTENDED';
    const cancelled = await tx.classBooking.update({
      where: { id: booking.id },
      data: { status: 'CANCELLED', position: null },
    });

    let promoted: { memberId: string } | null = null;
    if (wasBooked) {
      const next = await tx.classBooking.findFirst({
        where: { classId, status: 'WAITLISTED' },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      });
      if (next) {
        await tx.classBooking.update({
          where: { id: next.id },
          data: { status: 'BOOKED', position: null },
        });
        promoted = { memberId: next.memberId };
        await notify(
          next.memberId,
          'CLASS_WAITLIST_PROMOTED',
          'A spot opened up',
          `You are now booked into ${booking.class.name}. See you there!`,
          'group_class',
          classId,
          tx,
        );
      }
    }
    // إعادة ترقيم قائمة الانتظار بعد أي تغيير
    const waiting = await tx.classBooking.findMany({
      where: { classId, status: 'WAITLISTED' },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    });
    for (let i = 0; i < waiting.length; i += 1) {
      if (waiting[i].position !== i + 1) {
        await tx.classBooking.update({ where: { id: waiting[i].id }, data: { position: i + 1 } });
      }
    }
    const [bookedCount, waitlistCount] = await Promise.all([
      tx.classBooking.count({ where: { classId, status: { in: ['BOOKED', 'ATTENDED'] } } }),
      tx.classBooking.count({ where: { classId, status: 'WAITLISTED' } }),
    ]);
    return {
      booking: {
        ...cancelled,
        class: classSummary(booking.class, bookedCount, waitlistCount),
      },
      promotedMemberId: promoted?.memberId ?? null,
      waitlistPromoted: Boolean(promoted),
    };
  });
}

export async function assertClassBookingOwner(memberId: string, classId: string) {
  const booking = await prisma.classBooking.findUnique({
    where: { classId_memberId: { classId, memberId } },
  });
  if (!booking) throw notFound('Class booking');
  if (booking.memberId !== memberId) throw forbidden();
  return booking;
}



// حالة حجز العضو في كلاس معين — null لو ما حجز قبل كده (مش خطأ).
export async function myClassBooking(memberId: string, classId: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(classId)) {
    throw notFound('Class');
  }
  const groupClass = await prisma.groupClass.findUnique({
    where: { id: classId },
    include: { trainer: { include: { user: { select: { name: true } } } } },
  });
  if (!groupClass) throw notFound('Class');
  const [booking, bookedCount, waitlistCount] = await Promise.all([
    prisma.classBooking.findUnique({ where: { classId_memberId: { classId, memberId } } }),
    prisma.classBooking.count({ where: { classId, status: { in: ['BOOKED', 'ATTENDED'] } } }),
    prisma.classBooking.count({ where: { classId, status: 'WAITLISTED' } }),
  ]);
  const summary = {
    ...classSummary(groupClass, bookedCount, waitlistCount),
    trainerName: groupClass.trainer.user.name,
  };
  return {
    class: summary,
    booked: Boolean(booking && booking.status !== 'CANCELLED'),
    booking: booking ? { ...booking, class: summary } : null,
    status: booking?.status ?? null,
    position: booking?.position ?? null,
  };
}

// كلاساتي: حجوزات العضو نفسه (قادمة افتراضيًا) مع بيانات الكلاس والمدرب.
export async function listMyClasses(
  memberId: string,
  options: { scope?: 'upcoming' | 'past' | 'all'; status?: string } = {},
) {
  const scope = options.scope ?? 'upcoming';
  if (options.status && !['BOOKED', 'WAITLISTED', 'CANCELLED', 'ATTENDED'].includes(options.status)) {
    throw new ApiError(422, 'VALIDATION_ERROR', 'status must be BOOKED, WAITLISTED, CANCELLED, or ATTENDED');
  }
  const now = new Date();
  const bookings = await prisma.classBooking.findMany({
    where: {
      memberId,
      ...(options.status ? { status: options.status as never } : {}),
      class: {
        ...(scope === 'upcoming' ? { startsAt: { gte: now } } : {}),
        ...(scope === 'past' ? { startsAt: { lt: now } } : {}),
      },
    },
    include: {
      class: { include: { trainer: { include: { user: { select: { name: true } } } } } },
    },
    orderBy: { class: { startsAt: scope === 'past' ? 'desc' : 'asc' } },
  });
  const classIds = [...new Set(bookings.map((b) => b.classId))];
  const counts = classIds.length
    ? await prisma.classBooking.groupBy({
        by: ['classId', 'status'],
        where: { classId: { in: classIds }, status: { in: ['BOOKED', 'WAITLISTED', 'ATTENDED'] } },
        _count: true,
      })
    : [];
  const countMap = new Map<string, { booked: number; waitlisted: number }>();
  for (const row of counts) {
    const entry = countMap.get(row.classId) ?? { booked: 0, waitlisted: 0 };
    if (row.status === 'WAITLISTED') entry.waitlisted += row._count;
    else entry.booked += row._count;
    countMap.set(row.classId, entry);
  }
  return bookings.map((booking) => {
    const bookedCount = countMap.get(booking.classId)?.booked ?? 0;
    const waitlistCount = countMap.get(booking.classId)?.waitlisted ?? 0;
    return {
      ...booking,
      class: {
        ...classSummary(booking.class, bookedCount, waitlistCount),
        trainerName: booking.class.trainer.user.name,
      },
    };
  });
}
