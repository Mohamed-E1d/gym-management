import { PrismaClient } from '@prisma/client';

// نسخة واحدة من Prisma Client في التطبيق كله
export const prisma = new PrismaClient();
