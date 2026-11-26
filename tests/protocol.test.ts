import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_SEAT_COUNT,
  EMPTY_STAGE,
  bubbleText,
  formatClock,
  isSeatId,
  isStageLive,
  playerUrl,
  positionAt,
  seatLabel,
  type PlaybackState,
  type RoomView,
} from '../src/shared/protocol.ts';

const room = {
  sourceKind: 'video',
  sourceId: 'BV1GJ411x7h7',
  sourcePage: 2,
} as Pick<RoomView, 'sourceKind' | 'sourceId' | 'sourcePage'>;

test('座位编号从 A1 开始，并随行列数变化', () => {
  assert.equal(seatLabel(0), 'A1');
  assert.equal(seatLabel(7), 'A8');
  assert.equal(seatLabel(8), 'B1');
  assert.equal(seatLabel(DEFAULT_SEAT_COUNT - 1), 'F8');
  assert.equal(seatLabel(19, 5), 'D5');
  assert.equal(seatLabel(119, 12), 'J12');
  assert.equal(isSeatId(0), true);
  assert.equal(isSeatId(DEFAULT_SEAT_COUNT - 1), true);
  assert.equal(isSeatId(DEFAULT_SEAT_COUNT), false);
  assert.equal(isSeatId(19, 20), true);
  assert.equal(isSeatId(20, 20), false);
  assert.equal(isSeatId(119, 120), true);
  assert.equal(isSeatId(120, 120), false);
  assert.equal(isSeatId(-1), false);
  assert.equal(isSeatId(1.5), false);
  assert.equal(isSeatId('3'), false);
});

test('播放位置在播放中随时间前进，暂停时保持不动', () => {
  const playing: PlaybackState = { version: 1, baseSec: 10, atMs: 1_000, playing: true };
  assert.equal(positionAt(playing, 1_000), 10);
  assert.equal(positionAt(playing, 4_500), 13.5);

  const paused: PlaybackState = { version: 2, baseSec: 13.5, atMs: 4_500, playing: false };
  assert.equal(positionAt(paused, 60_000), 13.5);
});

test('点播播放器地址带 bvid、分集与整数秒', () => {
  const url = new URL(playerUrl(room, 65.7, true, false));
  assert.equal(url.host, 'player.bilibili.com');
  assert.equal(url.searchParams.get('bvid'), 'BV1GJ411x7h7');
  assert.equal(url.searchParams.get('p'), '2');
  assert.equal(url.searchParams.get('t'), '66');
  assert.equal(url.searchParams.get('autoplay'), '1');
  assert.equal(url.searchParams.get('danmaku'), '0');
});

test('直播播放器地址使用活动播放器与 cid', () => {
  const url = new URL(
    playerUrl({ sourceKind: 'live', sourceId: '30527224', sourcePage: 1 }, 0, true, true),
  );
  assert.equal(url.host, 'www.bilibili.com');
  assert.equal(url.pathname, '/blackboard/live/live-activity-player.html');
  assert.equal(url.searchParams.get('cid'), '30527224');
  assert.equal(url.searchParams.get('quality'), '0');
  assert.equal(url.searchParams.get('muted'), '1');
});

test('影院舞台只在共享且放映者在线时可看', () => {
  assert.equal(isStageLive(EMPTY_STAGE), false);
  assert.equal(isStageLive({ ...EMPTY_STAGE, sharing: true }), true);
  assert.equal(isStageLive({ ...EMPTY_STAGE, sharing: true, hostLost: true }), false);
  assert.equal(isStageLive(null), false);
});

test('影院模式没有 B 站播放器地址', () => {
  assert.equal(
    playerUrl({ sourceKind: 'screen', sourceId: '', sourcePage: 1 }, 0, true, false),
    '',
  );
});

test('气泡只保留前 40 个字符，空白压缩成一个空格', () => {  assert.equal(bubbleText('  你好   世界  '), '你好 世界');
  const long = '一'.repeat(60);
  const short = bubbleText(long);
  assert.equal(short.length, 40);
  assert.equal(short.endsWith('…'), true);
});

test('时间轴格式化', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3 * 3600 + 4 * 60 + 5), '3:04:05');
});
