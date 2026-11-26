import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

const COVER_DIR = path.join(process.cwd(), 'data', 'covers');

/** 封面文件只允许这些文件名，避免路径穿越。 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ name: string }> },
): Promise<Response> {
  const { name } = await context.params;
  if (!/^[a-zA-Z0-9_-]+\.webp$/.test(name)) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const buffer = await readFile(path.join(COVER_DIR, name));
    return new Response(new Uint8Array(buffer), {
      headers: {
        'content-type': 'image/webp',
        'cache-control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
