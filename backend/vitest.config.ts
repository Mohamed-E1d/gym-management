import { defineConfig } from 'vitest/config';

// التيستات بتشتغل على داتابيز PostgreSQL حقيقية منفصلة (gym_test)
// مش mock، عشان القيود والـtransactions تتجرب فعلًا.
// قبل أول تشغيل: أنشئ الداتابيز وشغّل `DATABASE_URL=...gym_test npx prisma migrate deploy`
export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30000,
    // ملفات التيست بتشارك نفس الداتابيز — تشتغل بالتتابع مش بالتوازي
    fileParallelism: false,
    exclude: ['**/node_modules/**', 'dist/**'],
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      PAYMENT_WEBHOOK_SECRET: 'test-webhook-secret',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ||
        'postgresql://gym:gym@127.0.0.1:54329/gym_test?schema=public',
    },
  },
});
