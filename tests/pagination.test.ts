import assert from 'node:assert/strict';
import test from 'node:test';

import { pageWindow } from '../src/lib/pagination.ts';

test('页码窗口保留首尾与当前页附近', () => {
  assert.deepEqual(pageWindow(1, 10), [1, 2, 3, 4, null, 10]);
  assert.deepEqual(pageWindow(5, 10), [1, 2, 3, 4, 5, 6, 7, 8, null, 10]);
  assert.deepEqual(pageWindow(10, 10), [1, null, 7, 8, 9, 10]);
});

test('只有一页时不出现省略号', () => {
  assert.deepEqual(pageWindow(1, 1), [1]);
  assert.deepEqual(pageWindow(2, 3), [1, 2, 3]);
});
