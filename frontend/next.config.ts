import type { NextConfig } from 'next';

// الفرونت بيمرر /api/* للباك عشان كوكيز الجلسة تبقى same-origin
// (docs/API-CONTRACT.md §1) — في الإنتاج BACKEND_URL = رابط Render
const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${backendUrl}/api/:path*` }];
  },
};

export default nextConfig;
