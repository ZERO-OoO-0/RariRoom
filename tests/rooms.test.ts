import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL = 'file:../data/rariroom.db';

const { emptyPlayback, parsePlayback, serializePlayback, newRoomId, roomAcceptsActivity } = await import(
  '../src/lib/rooms.ts'
);

test('空的播放时间轴停在片头', () => {
  const playback = emptyPlayback(1_000);
  assert.equal(playback.baseSec, 0);
  assert.equal(playback.playing, false);
  assert.equal(playback.version, 1);
});

test('播放时间轴可以序列化后读回', () => {
  const playback = { version: 4, baseSec: 61, atMs: 1_234_567, playing: true };
  assert.deepEqual(parsePlayback(serializePlayback(playback)), playback);
});

test('损坏的播放时间轴回到片头，不抛出错误', () => {
  const playback = parsePlayback('not-json', 2_000);
  assert.equal(playback.baseSec, 0);
  assert.equal(playback.playing, false);
  assert.equal(parsePlayback('{"version":1}', 2_000).baseSec, 0);
});

test('放映厅编号是 8 位且不重复', () => {
  const ids = new Set<string>();
  for (let index = 0; index < 500; index += 1) {
    const id = newRoomId();
    assert.equal(id.length, 8);
    assert.match(id, /^[a-z2-9]+$/);
    ids.add(id);
  }
  assert.equal(ids.size, 500);
});

test('只有未开始和放映中的房间允许聊天与入座', () => {
  assert.equal(roomAcceptsActivity('scheduled'), true);
  assert.equal(roomAcceptsActivity('live'), true);
  assert.equal(roomAcceptsActivity('ended'), false);
  assert.equal(roomAcceptsActivity('cancelled'), false);
});
