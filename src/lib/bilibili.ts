/**
 * B 站地址解析与元数据读取。
 *
 * v1 只支持两种片源：
 * - video：`player.bilibili.com/player.html` 嵌入，参数含 bvid / p / t；
 * - live：`www.bilibili.com/blackboard/live/live-activity-player.html` 嵌入，参数含 cid。
 *
 * 元数据来自 B 站公开接口，读取失败直接抛出错误，页面把原因显示给用户。
 */

import { config } from './config.ts';
import type { SourceKind } from '../shared/protocol.ts';

export interface SourceInput {
  kind: SourceKind;
  /** video 为 BV 号，live 为直播房间号 */
  id: string;
  page: number;
}

export interface SourceMeta extends SourceInput {
  title: string;
  cover: string;
  owner: string;
  /** 点播视频时长（秒） */
  durationSec: number | null;
  /** 直播状态：1 直播中，0 未开播，2 轮播 */
  liveStatus: number | null;
}

const BVID_PATTERN = /BV[0-9A-Za-z]{10}(?![0-9A-Za-z])/;
const LIVE_PATTERN = /(?:live\.bilibili\.com\/(?:h5\/|blanc\/)?|room_id=)(\d+)/i;
const SHORT_PATTERN = /(?:b23\.tv|bili2233\.cn)\/[0-9A-Za-z]+/;

export function parseSourceInput(raw: string): SourceInput {
  const input = raw.trim();
  if (!input) throw new Error('请填写 B 站视频地址或直播房间号');
  if (input.includes('/bangumi/')) {
    throw new Error('番剧与影视区没有开放嵌入，请换一个普通投稿视频或直播间');
  }

  const pageMatch = input.match(/[?&]p=(\d+)/);
  const page = pageMatch ? Math.max(1, Number(pageMatch[1])) : 1;

  const bvid = input.match(BVID_PATTERN)?.[0];
  if (bvid) return { kind: 'video', id: bvid, page };

  const av = input.match(/(?:^|\/)(?:av|AV)(\d+)/);
  if (av) return { kind: 'video', id: `av${av[1]}`, page };

  const live = input.match(LIVE_PATTERN);
  if (live) return { kind: 'live', id: live[1], page: 1 };

  const short = input.match(SHORT_PATTERN);
  if (short) return { kind: 'video', id: `short:${short[0]}`, page: 1 };

  if (/^\d{1,12}$/.test(input)) return { kind: 'live', id: input, page: 1 };

  throw new Error('认不出这个地址。点播请贴 BV 号或视频链接，直播请贴房间号或直播间链接');
}

interface CacheEntry {
  meta: SourceMeta;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function normalizeCover(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('//')) return `https:${url}`;
  return url.replace(/^http:\/\//, 'https://');
}

function fetchJson(url: string): Promise<unknown> {
  return fetch(url, {
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      referer: 'https://www.bilibili.com/',
    },
    signal: AbortSignal.timeout(config.bilibiliTimeoutMs),
  }).then((response) => {
    if (!response.ok) throw new Error(`B 站接口返回 HTTP ${response.status}`);
    return response.json();
  });
}

interface ViewResponse {
  code?: number;
  message?: string;
  data?: {
    bvid?: string;
    title?: string;
    pic?: string;
    duration?: number;
    owner?: { name?: string };
  };
}

interface LiveResponse {
  code?: number;
  msg?: string;
  message?: string;
  data?: {
    room_id?: number;
    title?: string;
    user_cover?: string;
    keyframe?: string;
    background?: string;
    live_status?: number;
    uid?: number;
  };
}

async function probeVideo(input: SourceInput): Promise<SourceMeta> {
  const query = input.id.startsWith('av') ? `aid=${input.id.slice(2)}` : `bvid=${input.id}`;
  const payload = (await fetchJson(`https://api.bilibili.com/x/web-interface/view?${query}`)) as ViewResponse;
  if (payload.code !== 0 || !payload.data) {
    throw new Error(`B 站没有返回这个视频：${payload.message ?? payload.code ?? '未知原因'}`);
  }
  const data = payload.data;
  const bvid = data.bvid;
  if (!bvid) throw new Error('B 站没有返回 BV 号');
  return {
    kind: 'video',
    id: bvid,
    page: input.page,
    title: data.title ?? '未命名视频',
    cover: normalizeCover(data.pic),
    owner: data.owner?.name ?? '',
    durationSec: typeof data.duration === 'number' ? data.duration : null,
    liveStatus: null,
  };
}

async function probeLive(input: SourceInput): Promise<SourceMeta> {
  const payload = (await fetchJson(
    `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${encodeURIComponent(input.id)}`,
  )) as LiveResponse;
  if (payload.code !== 0 || !payload.data) {
    throw new Error(`B 站没有返回这个直播间：${payload.message ?? payload.msg ?? payload.code ?? '未知原因'}`);
  }
  const data = payload.data;
  return {
    kind: 'live',
    id: String(data.room_id ?? input.id),
    page: 1,
    title: data.title ?? '未命名直播间',
    cover: normalizeCover(data.user_cover ?? data.keyframe ?? data.background),
    owner: '',
    durationSec: null,
    liveStatus: typeof data.live_status === 'number' ? data.live_status : null,
  };
}

async function resolveShort(input: SourceInput): Promise<SourceInput> {
  const response = await fetch(`https://${input.id.slice('short:'.length)}`, {
    redirect: 'follow',
    headers: {
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(config.bilibiliTimeoutMs),
  });
  if (!response.ok) throw new Error(`短链接打不开：HTTP ${response.status}`);
  const resolved = parseSourceInput(response.url);
  if (resolved.id.startsWith('short:')) throw new Error('短链接没有跳转到具体的视频');
  return resolved;
}

export async function probeSource(input: SourceInput): Promise<SourceMeta> {
  let target = input;
  if (target.kind === 'video' && target.id.startsWith('short:')) {
    target = await resolveShort(target);
  }
  const key = `${target.kind}:${target.id}:${target.page}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.meta;

  const meta = target.kind === 'video' ? await probeVideo(target) : await probeLive(target);
  if (cache.size > 200) cache.clear();
  cache.set(key, { meta, expiresAt: Date.now() + CACHE_TTL_MS });
  return meta;
}

/** 供后续页面与测试使用：判断一个地址是点播还是直播（不访问网络）。 */
export function describeSourceInput(raw: string): string {
  const input = parseSourceInput(raw);
  return input.kind === 'video' ? `视频 ${input.id}${input.page > 1 ? ` 第 ${input.page} 集` : ''}` : `直播间 ${input.id}`;
}
