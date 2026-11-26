import assert from 'node:assert/strict';
import test from 'node:test';

import { parseSourceInput } from '../src/lib/bilibili.ts';

test('识别 BV 号与视频链接中的分集', () => {
  assert.deepEqual(parseSourceInput('BV1GJ411x7h7'), {
    kind: 'video',
    id: 'BV1GJ411x7h7',
    page: 1,
  });
  assert.deepEqual(parseSourceInput('https://www.bilibili.com/video/BV1GJ411x7h7?p=3'), {
    kind: 'video',
    id: 'BV1GJ411x7h7',
    page: 3,
  });
});

test('识别 av 号', () => {
  assert.deepEqual(parseSourceInput('https://www.bilibili.com/video/av80433022'), {
    kind: 'video',
    id: 'av80433022',
    page: 1,
  });
});

test('识别直播房间号与直播间链接', () => {
  assert.deepEqual(parseSourceInput('30527224'), {
    kind: 'live',
    id: '30527224',
    page: 1,
  });
  assert.deepEqual(parseSourceInput('https://live.bilibili.com/30527224?broadcast_type=0'), {
    kind: 'live',
    id: '30527224',
    page: 1,
  });
  assert.deepEqual(parseSourceInput('https://live.bilibili.com/h5/123456'), {
    kind: 'live',
    id: '123456',
    page: 1,
  });
});

test('识别 b23.tv 短链接，番剧地址给出明确提示', () => {
  assert.deepEqual(parseSourceInput('https://b23.tv/abc123'), {
    kind: 'video',
    id: 'short:b23.tv/abc123',
    page: 1,
  });
  assert.throws(() => parseSourceInput('https://www.bilibili.com/bangumi/play/ep123456'), /番剧/);
});

test('无法识别的地址直接报错', () => {
  assert.throws(() => parseSourceInput(''), /请填写/);
  assert.throws(() => parseSourceInput('随便写点什么'), /认不出/);
  assert.throws(() => parseSourceInput('https://www.bilibili.com/video/BV1GJ411x7h7x'), /认不出/);
});
