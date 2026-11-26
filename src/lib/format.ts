import type { RoomStatus } from '@/shared/protocol';

const DATE_TIME = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const TIME_ONLY = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const DATE_ONLY = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function formatDate(ms: number): string {
  const parts = DATE_ONLY.formatToParts(new Date(ms));
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}/${pick('month')}/${pick('day')}`;
}

export function formatDateTime(ms: number): string {
  const parts = DATE_TIME.formatToParts(new Date(ms));
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${Number(pick('month'))}月${Number(pick('day'))}日 ${pick('hour')}:${pick('minute')}`;
}

const SHANGHAI_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 把毫秒时间转成 datetime-local 的上海时间字符串，避免服务器与浏览器的时区不同导致水合不一致。 */
export function toShanghaiInput(ms: number): string {
  const parts = SHANGHAI_PARTS.formatToParts(new Date(ms));
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${pick('year')}-${pick('month')}-${pick('day')}T${pick('hour')}:${pick('minute')}`;
}

/** datetime-local 的值按上海时间解释，返回 Unix 毫秒。 */
export function fromShanghaiInput(value: string): number {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return Number.NaN;
  const [, year, month, day, hour, minute] = match;
  return Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour) - 8, Number(minute));
}

export function formatTime(ms: number): string {
  return TIME_ONLY.format(new Date(ms));
}

export function formatRange(startAt: number, endAt: number): string {
  const start = formatDateTime(startAt);
  const end = formatTime(endAt);
  return `${start} — ${end}`;
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes} 分钟`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分钟`;
}

export function statusLabel(status: RoomStatus): string {
  switch (status) {
    case 'live':
      return '正在放映';
    case 'scheduled':
      return '即将开始';
    case 'ended':
      return '已结束';
    case 'cancelled':
      return '已取消';
  }
}

export function statusTone(status: RoomStatus): string {
  switch (status) {
    case 'live':
      return 'live';
    case 'scheduled':
      return 'soon';
    case 'ended':
      return 'past';
    case 'cancelled':
      return 'past';
  }
}

export function sourceLabel(kind: 'video' | 'live' | 'screen'): string {
  if (kind === 'screen') return '影院';
  return kind === 'live' ? '直播' : '点播';
}
