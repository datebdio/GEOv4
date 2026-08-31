import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { authenticationRequiredForUrl, profilePath, sanitizeAccount } from './session.mjs';

test('session profiles are isolated by platform and sanitized account key', () => {
  const root = '/tmp/geov4-publisher';
  const target = profilePath(root, 'zhihu', '../企业 账号/01');
  assert.equal(target, path.join(root, 'profiles', 'zhihu', sanitizeAccount('../企业 账号/01')));
  assert.ok(target.startsWith(path.join(root, 'profiles', 'zhihu')));
});

test('account names are required and bounded', () => {
  assert.throws(() => sanitizeAccount('   '), /invalid_account/);
  assert.ok(sanitizeAccount('x'.repeat(300)).length <= 160);
});

test('common authentication redirects are recognized', () => {
  assert.equal(authenticationRequiredForUrl('https://www.zhihu.com/signin?next=/write'), true);
  assert.equal(authenticationRequiredForUrl('https://passport.baidu.com/v2/?login'), true);
  assert.equal(authenticationRequiredForUrl('https://zhuanlan.zhihu.com/write'), false);
});


test('profile path never escapes the platform profile root', () => {
  const root = '/tmp/geov4-session-test';
  const platformRoot = path.resolve(root, 'profiles', 'zhihu');
  for (const account of ['.', '..', '../..', '../../outside', '/tmp/outside']) {
    const profile = profilePath(root, 'zhihu', account);
    assert.ok(profile.startsWith(`${platformRoot}${path.sep}`), `${account} escaped to ${profile}`);
  }
});
