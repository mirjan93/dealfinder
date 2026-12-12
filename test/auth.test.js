import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.APP_USER = 'tester'; process.env.APP_PASSWORD = 'pw-123'; process.env.SESSION_SECRET = 'x'.repeat(64);
const auth = await import('../lib/auth.js');

test('right password signs in, wrong one does not', () => {
  assert.equal(auth.checkLogin('Tester', 'pw-123').name, 'tester');
  assert.equal(auth.checkLogin('tester', 'nope'), null);
  assert.equal(auth.checkLogin('nobody', 'pw-123'), null);
});
test('session cookie round-trips and rejects tampering', () => {
  const c = auth.sessionCookie(auth.checkLogin('tester', 'pw-123'), true).split(';')[0];
  assert.equal(auth.userOf({ headers: { cookie: c } }).name, 'tester');
  assert.equal(auth.userOf({ headers: { cookie: c.slice(0, -2) + 'aa' } }), null);
  assert.equal(auth.userOf({ headers: {} }), null);
});
test('locks after 10 wrong tries', () => {
  for (let i = 0; i < 10; i++) auth.failedTry('1.2.3.4');
  assert.equal(auth.tooManyTries('1.2.3.4'), true);
  auth.clearTries('1.2.3.4');
  assert.equal(auth.tooManyTries('1.2.3.4'), false);
});
