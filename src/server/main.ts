/**
 * RariRoom 入口：一个 Node 进程同时承载 Next.js 页面与放映厅 WebSocket 服务。
 *
 *   npm run dev      # 开发：Next dev + WS（默认 http://127.0.0.1:3020）
 *   npm run start    # 生产：需要先 npm run build
 */

import { createServer } from 'node:http';

// 自定义服务器里的 Prisma / 会话密钥要比 Next 更早拿到 .env
try {
  process.loadEnvFile('.env');
} catch {
  // 没有 .env 时使用进程环境变量
}

const dev = process.argv.includes('--dev');
const env = process.env as Record<string, string | undefined>;
if (!env.NODE_ENV) env.NODE_ENV = dev ? 'development' : 'production';

const { config, sessionSecretIsDefault } = await import('../lib/config.ts');

if (!dev) {
  if (sessionSecretIsDefault() || config.sessionSecret.length < 32) {
    console.error(
      '[rariroom] 生产环境必须设置 SESSION_SECRET（至少 32 个字符，且不能使用默认值），已拒绝启动。生成方法：openssl rand -hex 32',
    );
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error('[rariroom] 缺少 DATABASE_URL，已拒绝启动。');
    process.exit(1);
  }
  if (config.devLogin) {
    console.warn('[rariroom] RARIROOM_DEV_LOGIN=1：任何人都能用任意名字建号。正式域名请改成 0。');
  }
  if (config.baseUrl.startsWith('http://')) {
    console.warn(`[rariroom] RARIROOM_BASE_URL 仍是 http（${config.baseUrl}），生产应使用 https。`);
  }
}

const next = (await import('next')).default;
const { RoomHub } = await import('./hub.ts');
const { setHub } = await import('./instance.ts');
const { prisma } = await import('../lib/prisma.ts');
const { parsePlayback, serializePlayback } = await import('../lib/rooms.ts');
const { resolveAvatarUrl } = await import('../lib/avatar.ts');
const { positionAt } = await import('../shared/protocol.ts');

// 老账号的 avatarUrl 可能是空的；主站的 /api/avatar/<sub> 永远能给出同一张图。
const avatarless = await prisma.user.findMany({ where: { avatarUrl: null }, select: { id: true } });
let filledAvatars = 0;
for (const user of avatarless) {
  const url = resolveAvatarUrl(null, user.id);
  if (!url) continue;
  await prisma.user.update({ where: { id: user.id }, data: { avatarUrl: url } });
  filledAvatars += 1;
}
if (filledAvatars > 0) {
  console.log(`[rariroom] 为 ${filledAvatars} 个老账号补上了主站头像地址。`);
}

// 进程重启时，正在播放的房间先停在断开那一刻的位置，等房主回来再继续。
const staleRooms = await prisma.room.findMany({ where: { status: 'live' } });
const frozenAt = Date.now();
let frozenCount = 0;
for (const room of staleRooms) {
  const playback = parsePlayback(room.playbackJson, frozenAt);
  if (!playback.playing) continue;
  const frozen = {
    ...playback,
    version: playback.version + 1,
    baseSec: positionAt(playback, frozenAt),
    atMs: frozenAt,
    playing: false,
  };
  await prisma.room.update({
    where: { id: room.id },
    data: { playbackJson: serializePlayback(frozen) },
  });
  frozenCount += 1;
}
if (frozenCount > 0) {
  console.log(`[rariroom] 有 ${frozenCount} 场放映在重启时暂停，房主进入后可以继续播放。`);
}

const app = next({ dev, hostname: config.host, port: config.port });
await app.prepare();
const handle = app.getRequestHandler();

const server = createServer((request, response) => {
  void handle(request, response).catch((error: unknown) => {
    console.error('[next] 请求处理失败', request.url, error);
    if (!response.headersSent) {
      response.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    }
    response.end('internal server error');
  });
});

const hub = new RoomHub();
setHub(hub);

const nextUpgrade = app.getUpgradeHandler();
server.on('upgrade', (request, socket, head) => {
  const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
  if (pathname === '/ws') {
    hub.handleUpgrade(request, socket, head);
    return;
  }
  nextUpgrade(request, socket, head);
});

server.listen(config.port, config.host, () => {
  console.log(`[rariroom] ${dev ? '开发' : '生产'}服务器：http://${config.host}:${config.port}`);
});

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[rariroom] 收到 ${signal}，正在关闭…`);
  hub.close();
  server.close();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
