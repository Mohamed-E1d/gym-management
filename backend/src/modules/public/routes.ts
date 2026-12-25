import { Router } from 'express';
import { prisma } from '../../prisma';
import { asyncHandler } from '../../lib/http';
import { notFound } from '../../lib/errors';
import { listClasses } from '../../services/classes';

export const publicRouter = Router();

// صفحات عامة من غير تسجيل دخول: الباقات والمدربين
publicRouter.get(
  '/plans',
  asyncHandler(async (_req, res) => {
    const plans = await prisma.membershipPlan.findMany({
      where: { isActive: true },
      orderBy: { durationDays: 'asc' },
    });
    return res.json({ data: plans });
  }),
);

publicRouter.get(
  '/pt-packages',
  asyncHandler(async (_req, res) => {
    const packages = await prisma.ptPackage.findMany({
      where: { isActive: true },
      orderBy: { sessionCount: 'asc' },
    });
    return res.json({ data: packages });
  }),
);

const trainerSelect = {
  userId: true,
  specialization: true,
  experienceYears: true,
  certifications: true,
  bio: true,
  sessionPrice: true,
  acceptingClients: true,
  user: { select: { name: true } },
} as const;

publicRouter.get(
  '/trainers',
  asyncHandler(async (_req, res) => {
    const trainers = await prisma.trainerProfile.findMany({
      where: { user: { status: 'ACTIVE' } },
      select: trainerSelect,
      orderBy: { experienceYears: 'desc' },
    });
    return res.json({ data: trainers });
  }),
);

publicRouter.get(
  '/trainers/:id',
  asyncHandler(async (req, res) => {
    const trainer = await prisma.trainerProfile.findUnique({
      where: { userId: req.params.id },
      select: { ...trainerSelect, availability: true },
    });
    if (!trainer) throw notFound('Trainer');
    return res.json({ data: trainer });
  }),
);

publicRouter.get(
  '/classes',
  asyncHandler(async (_req, res) => res.json({ data: await listClasses() })),
);
