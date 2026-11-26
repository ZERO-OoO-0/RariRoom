import assert from 'node:assert/strict';
import test from 'node:test';

process.env.SESSION_SECRET = 'test-secret-for-rariroom-oauth-tests-123456';
process.env.RARIROOM_OAUTH_CLIENT_ID = 'client-id';
process.env.RARIROOM_OAUTH_CLIENT_SECRET = 'client-secret';
process.env.RARIROOM_OAUTH_REDIRECT_URI = 'https://rariroom.raricy.com/auth/callback';
process.env.RARIROOM_BASE_URL = 'https://rariroom.raricy.com';
process.env.RARIROOM_OAUTH_ISSUER = 'https://raricy.com';

const { buildAuthorizeUrl } = await import('../src/lib/oauth.ts');
const { oauthUsableHere, absoluteUrl, secureCookies } = await import('../src/lib/config.ts');
const { parseStateCookie, safeNext, STATE_COOKIE } = await import('../src/lib/oauth-state.ts');

test('授权地址带齐 response_type、client_id、回调与 state', () => {
  const url = new URL(buildAuthorizeUrl('abc123'));
  assert.equal(url.origin, 'https://raricy.com');
  assert.equal(url.pathname, '/oauth/authorize');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('client_id'), 'client-id');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://rariroom.raricy.com/auth/callback');
  assert.equal(url.searchParams.get('scope'), 'profile');
  assert.equal(url.searchParams.get('state'), 'abc123');
});

test('回调 host 与站点一致时启用 OAuth，站点地址走 https', () => {
  assert.equal(oauthUsableHere(), true);
  assert.equal(secureCookies(), true);
  assert.equal(absoluteUrl('/rooms/abc'), 'https://rariroom.raricy.com/rooms/abc');
});

test('state Cookie 能带住站内 next，拒绝站外跳转', () => {
  assert.equal(STATE_COOKIE, 'rariroom_oauth_state');
  assert.deepEqual(parseStateCookie('abc|/rooms/123'), { state: 'abc', next: '/rooms/123' });
  assert.equal(parseStateCookie(undefined), null);
  assert.equal(safeNext('//evil.example.com'), '/');
  assert.equal(safeNext('https://evil.example.com'), '/');
  assert.equal(safeNext('/ok?x=1'), '/ok?x=1');
});
