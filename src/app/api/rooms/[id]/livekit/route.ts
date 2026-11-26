import { NextResponse } from 'next/server';
import { AccessToken } from 'livekit-server-sdk';

import { config, livekitConfigured } from '@/lib/config';
import { getCurrentUser } from '@/lib/session';
import { accessFor, canAttend, getRoomWithHost, roomAcceptsActivity, roomStatusOf } from '@/lib/rooms';

/**
 * 影院模式的 LiveKit 入场令牌。
 *
 * 房间名就是 Room.id；只有房主能 publish，观众只能 subscribe。
 * 媒体流不经过 Next，这里只负责签名。
 */
export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });

  const { id } = await context.params;
  const room = await getRoomWithHost(id);
  if (!room) return NextResponse.json({ error: '放映厅不存在' }, { status: 404 });
  if (room.sourceKind !== 'screen') {
    return NextResponse.json({ error: '这个放映厅不是影院模式' }, { status: 400 });
  }
  if (!roomAcceptsActivity(roomStatusOf(room))) {
    return NextResponse.json({ error: '放映已经结束' }, { status: 409 });
  }
  const access = await accessFor(room, user);
  if (!canAttend(access)) {
    return NextResponse.json({ error: '你还没有入场资格' }, { status: 403 });
  }
  if (!livekitConfigured()) {
    return NextResponse.json(
      { error: '影院模式还没有配置 LiveKit，请联系管理员完成部署' },
      { status: 503 },
    );
  }

  const canPublish = room.hostId === user.id;
  const token = new AccessToken(config.livekit.apiKey, config.livekit.apiSecret, {
    identity: user.id,
    name: user.username,
    ttl: '4h',
    metadata: JSON.stringify({ avatarUrl: user.avatarUrl }),
  });
  token.addGrant({
    room: room.id,
    roomJoin: true,
    canPublish,
    canSubscribe: true,
    canPublishData: false,
  });

  return NextResponse.json({
    url: config.livekit.url,
    token: await token.toJwt(),
    canPublish,
  });
}
