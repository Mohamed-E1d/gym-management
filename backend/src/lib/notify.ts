import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';

// إشعارات داخل النظام (MVP). الإيميل Phase 2 — الواجهة دي بتخلي
// إضافة قناة جديدة بعدين من غير ما نلمس أماكن الاستدعاء.
export async function notify(
  userId: string,
  type: string,
  title: string,
  body: string,
  entity?: string,
  entityId?: string,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma;
  await db.notification.create({ data: { userId, type, title, body, entity, entityId } });
}
