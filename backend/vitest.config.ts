import { defineConfig } from 'vitest/config';

// التيستات بتشتغل على داتابيز PostgreSQL حقيقية منفصلة (gym_test)
// مش mock، عشان القيود والـtransactions تتجرب فعلًا.
// قبل أول تشغيل: أنشئ الداتابيز وشغّل `DATABASE_URL=...gym_test npx prisma migrate deploy`
export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 60000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ||
        'postgresql://gym:gym@127.0.0.1:54329/gym_test?schema=public',
    },
  },
});
