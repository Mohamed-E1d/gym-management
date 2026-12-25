import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4000),
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  sessionCookie: 'iron_session',
  csrfCookie: 'iron_csrf',
  sessionDays: 7,
};
