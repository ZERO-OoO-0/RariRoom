import assert from 'node:assert/strict';
import test from 'node:test';

const { canCreateCinema, canCreateRoom } = await import('../src/lib/admin-access.ts');

test('所有登录用户都能发起 B 站放映与影院模式', () => {
  assert.equal(canCreateRoom({ username: 'someone' }), true);
  assert.equal(canCreateCinema({ username: 'someone' }), true);
  assert.equal(canCreateRoom({ username: 'ZERO' }), true);
  assert.equal(canCreateCinema({ username: 'ZERO' }), true);
  assert.equal(canCreateRoom(null), false);
  assert.equal(canCreateCinema(null), false);
});
