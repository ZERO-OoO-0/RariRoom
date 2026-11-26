import assert from 'node:assert/strict';
import test from 'node:test';

import { formatDateTime, formatRange, formatTime, fromShanghaiInput, toShanghaiInput } from '../src/lib/format.ts';

test('时间按上海时区显示，不出现重复的「日」', () => {
  const stamp = Date.UTC(2026, 10, 19, 12, 30);
  assert.equal(formatDateTime(stamp), '11月19日 20:30');
  assert.equal(formatTime(stamp), '20:30');
  assert.equal(formatRange(stamp, stamp + 90 * 60_000), '11月19日 20:30 — 22:00');
});

test('datetime-local 的值按上海时间与时间戳互转', () => {
  const stamp = Date.UTC(2026, 10, 19, 12, 30);
  assert.equal(toShanghaiInput(stamp), '2026-11-19T20:30');
  assert.equal(fromShanghaiInput('2026-11-19T20:30'), stamp);
  assert.equal(Number.isNaN(fromShanghaiInput('乱写')), true);
});
