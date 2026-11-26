import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { NextResponse } from 'next/server';
import sharp from 'sharp';

import { getCurrentUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { jsonError } from '@/lib/http';
import { rateLimit, tooManyRequests } from '@/lib/rate-limit';

const MAX_BYTES = 10 * 1024 * 1024;
const COVER_DIR = path.join(process.cwd(), 'data', 'covers');
const PUBLIC_PREFIX = '/api/covers/';

type CoverKind = 'jpeg' | 'png' | 'webp';

function detectKind(buffer: Buffer): CoverKind | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

/** 房主上传/替换封面：原图压成 1280×720 内的 WebP，存到 data/covers。 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);

  const { id } = await context.params;
  const room = await prisma.room.findUnique({
    where: { id },
    select: { id: true, hostId: true, sourceCover: true },
  });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.hostId !== user.id) return jsonError('只有放映员可以更换封面', 403);

  const limited = rateLimit(`cover-upload:${user.id}`, 8, 60_000);
  if (!limited.ok) return tooManyRequests(limited.retryAfter);

  let file: FormDataEntryValue | null;
  try {
    const form = await request.formData();
    file = form.get('cover');
  } catch {
    return jsonError('上传内容格式错误');
  }
  if (!(file instanceof File)) return jsonError('没有收到图片');
  if (file.size === 0) return jsonError('图片是空的');
  if (file.size > MAX_BYTES) return jsonError('封面不能超过 10MB', 413);

  const original = Buffer.from(await file.arrayBuffer());
  if (!detectKind(original)) return jsonError('只支持 JPG、PNG 或 WebP 图片', 415);

  let processed: Buffer;
  try {
    processed = await sharp(original, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: 1280, height: 720, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch {
    return jsonError('这张图片无法处理，请换一张试试', 400);
  }

  const filename = `${room.id}-${randomBytes(4).toString('hex')}.webp`;
  await mkdir(COVER_DIR, { recursive: true });
  await writeFile(path.join(COVER_DIR, filename), processed);

  const cover = `${PUBLIC_PREFIX}${filename}`;
  await prisma.room.update({ where: { id: room.id }, data: { sourceCover: cover } });

  if (room.sourceCover.startsWith(PUBLIC_PREFIX)) {
    const previous = room.sourceCover.slice(PUBLIC_PREFIX.length);
    if (/^[a-zA-Z0-9_-]+\.webp$/.test(previous)) {
      await unlink(path.join(COVER_DIR, previous)).catch(() => undefined);
    }
  }

  return NextResponse.json({ cover });
}

/** 删除上传的封面；B 站封面不归这里管。 */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return jsonError('请先登录', 401);

  const { id } = await context.params;
  const room = await prisma.room.findUnique({
    where: { id },
    select: { id: true, hostId: true, sourceCover: true },
  });
  if (!room) return jsonError('放映厅不存在', 404);
  if (room.hostId !== user.id) return jsonError('只有放映员可以删除封面', 403);
  if (!room.sourceCover.startsWith(PUBLIC_PREFIX)) {
    return jsonError('当前封面不是上传的，不能删除', 400);
  }

  await prisma.room.update({ where: { id: room.id }, data: { sourceCover: '' } });
  const filename = room.sourceCover.slice(PUBLIC_PREFIX.length);
  if (/^[a-zA-Z0-9_-]+\.webp$/.test(filename)) {
    await unlink(path.join(COVER_DIR, filename)).catch(() => undefined);
  }
  return NextResponse.json({ cover: '' });
}
