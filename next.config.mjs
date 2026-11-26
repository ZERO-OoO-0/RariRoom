import path from 'node:path';

/**
 * RariRoom 的 Next.js 配置。
 *
 * 放映厅的实时状态由同一个 Node 进程里的 WebSocket 服务维护（`src/server/main.ts`），
 * 因此 Prisma 与 ws 保留为外部依赖，不进入 webpack bundle。
 *
 * @type {import('next').NextConfig}
 */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@prisma/client', 'ws', 'livekit-server-sdk'],
  eslint: { ignoreDuringBuilds: true },
  images: { unoptimized: true },
  outputFileTracingRoot: path.resolve(process.cwd()),
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/icon.svg' }];
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      // 封面来自 B 站图床，头像来自聪明山
      "img-src 'self' data: blob: https:",
      "style-src 'self' 'unsafe-inline'",
      process.env.NODE_ENV === 'development'
        ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'"
        : "script-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      // 影院模式的 MediaStream 走 srcObject，blob: 留给播放器内部
      "media-src 'self' blob: https:",
      "worker-src 'self' blob:",
      "connect-src 'self' ws: wss:",
      // 放映画面只允许 B 站的嵌入播放器
      "frame-src https://player.bilibili.com https://www.bilibili.com https://live.bilibili.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');

    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), display-capture=(self), geolocation=(), payment=()' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
    ];
  },
};

export default nextConfig;
