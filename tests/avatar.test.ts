import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveAvatarUrl } from '../src/lib/avatar.ts';

const UUID = '6f9619ff-8b86-d011-b42d-00c04fc964ff';

test('主站返回绝对头像时直接使用', () => {
  assert.equal(
    resolveAvatarUrl(`https://raricy.com/api/avatar/${UUID}`, UUID),
    `https://raricy.com/api/avatar/${UUID}`,
  );
});

test('主站没有头像文件时回退到 identicon 路由', () => {
  assert.equal(resolveAvatarUrl(null, UUID), `https://raricy.com/api/avatar/${UUID}`);
});

test('相对地址按主站 origin 补全，http 升级为 https', () => {
  assert.equal(resolveAvatarUrl(`/api/avatar/${UUID}`, UUID), `https://raricy.com/api/avatar/${UUID}`);
  assert.equal(resolveAvatarUrl(`//cdn.raricy.com/a.png`, UUID), `https://cdn.raricy.com/a.png`);
  assert.equal(resolveAvatarUrl('http://raricy.com/a.png', UUID), 'https://raricy.com/a.png');
});

test('开发账号的 id 不是主站头像 id，不回退', () => {
  assert.equal(resolveAvatarUrl(null, 'dev:someone'), null);
  assert.equal(resolveAvatarUrl('', ''), null);
});
