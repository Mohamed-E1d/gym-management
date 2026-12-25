import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { Prisma } from '@prisma/client';
import { config } from './config';
import { ApiError } from './lib/errors';
import { csrfProtection } from './middleware/csrf';
import { authRouter } from './modules/auth/routes';
import { publicRouter } from './modules/public/routes';
import { adminRouter } from './modules/admin/routes';
import { trainerRouter } from './modules/trainer/routes';
import { memberRouter } from './modules/member/routes';
import { notificationsRouter } from './modules/notifications/routes';
import { webhooksRouter } from './modules/webhooks/routes';

// Modular monolith: تطبيق واحد، وحدات منفصلة لكل دور —
// من غير تعقيد microservices (docs/PRD.md §3)
export const app = express();

app.disable('x-powered-by');
app.use(helmet());
app.use(
  cors({
    origin: config.frontendUrl,
    credentials: true, // الكوكيز لازم تعدي بين الفرونت والباك
  }),
);
// حد لحجم الـbody + الاحتفاظ بالنسخة الخام للتحقق من توقيع الـwebhook
app.use(
  express.json({
    limit: '100kb',
    verify: (req, _res, buf) => {
      (req as typeof req & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use(csrfProtection);

app.get('/health', (_req, res) => res.json({ ok: true, service: 'iron-house-api' }));

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/public', publicRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/trainer', trainerRouter);
app.use('/api/v1/member', memberRouter);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/webhooks', webhooksRouter);

app.use((_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found')));

// معالج أخطاء واحد: كل خطأ يطلع بنفس الشكل { error: { code, message } }
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    return res
      .status(err.status)
      .json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res
        .status(409)
        .json({ error: { code: 'CONFLICT', message: 'A record with this unique value already exists' } });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
    }
  }
  console.error(err);
  return res
    .status(500)
    .json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
});

// Vercel serverless entry point
export default app;
