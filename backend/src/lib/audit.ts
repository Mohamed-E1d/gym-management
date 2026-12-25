import type { Prisma } from '@prisma/client';
import { prisma } from '../prisma';

// سجل تدقيق للعمليات الحساسة: مين عمل ايه وامتى (docs/SECURITY-AND-TESTING.md §4)
export async function audit(
  actorId: string | null,
  action: string,
  entity: string,
  entityId?: string | null,
  after?: Prisma.InputJsonValue,
  tx?: Prisma.TransactionClient,
) {
  const db = tx ?? prisma;
  await db.auditLog.create({
    data: { actorId, action, entity, entityId: entityId ?? null, after },
  });
}
