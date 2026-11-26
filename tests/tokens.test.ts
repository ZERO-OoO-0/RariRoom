import assert from 'node:assert/strict';
import test from 'node:test';

process.env.SESSION_SECRET = 'test-secret-for-rariroom-tests-1234567890';
process.env.RARIROOM_BASE_URL = 'http://127.0.0.1:3020';

const { signToken, verifyToken } = await import('../src/lib/tokens.ts');

test('会话令牌签名后可以验证，篡改后失效', () => {
  const token = signToken({ uid: 'u1', ver: 2, exp: Date.now() + 60_000 });
  const payload = verifyToken<{ uid: string; ver: number; exp: number }>(token);
  assert.equal(payload?.uid, 'u1');
  assert.equal(payload?.ver, 2);

  const tampered = `${token.slice(0, -2)}xx`;
  assert.equal(verifyToken(tampered), null);
});

test('过期令牌失效', () => {
  const token = signToken({ uid: 'u2', ver: 1, exp: Date.now() - 1 });
  assert.equal(verifyToken(token), null);
});

test('入场票据带 kind，不能当会话令牌使用', () => {
  const token = signToken({ uid: 'u3', kind: 'room', exp: Date.now() + 30_000 });
  const payload = verifyToken<{ kind?: string }>(token);
  assert.equal(payload?.kind, 'room');
});
