// Run: node --experimental-strip-types scripts/test-chunked-storage.mjs
import { createChunkedStorage } from '../src/lib/chunkedStorage.ts';
let n = 0, failed = 0;
const check = (name, cond) => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name}`); } };
const mem = (opts = {}) => {
  const m = new Map();
  return {
    m,
    async getItem(k) { if (opts.failGet) throw new Error('keychain unavailable'); return m.has(k) ? m.get(k) : null; },
    async setItem(k, v) { if (opts.failSet) throw new Error('keychain full'); if (opts.maxLen && v.length > opts.maxLen) throw new Error('value too large'); m.set(k, v); },
    async removeItem(k) { m.delete(k); },
  };
};
const big = JSON.stringify({ access_token: 'a'.repeat(1500), refresh_token: 'r'.repeat(300), user: { id: 'u', meta: 'm'.repeat(2500) } });

{ // round trip, chunks stay under the limit
  const secure = mem({ maxLen: 1800 }), plain = mem();
  const s = createChunkedStorage({ secure, plain, chunkSize: 1500 });
  await s.setItem('sb-x-auth-token', big);
  check('a ~4.5 KB session is stored in several small pieces', secure.m.size > 3 && [...secure.m.values()].every((v) => v.length <= 1800));
  check('it reads back exactly', (await s.getItem('sb-x-auth-token')) === big);
  check('nothing is left in the plain store', plain.m.size === 0);
  await s.setItem('sb-x-auth-token', 'short');
  check('shrinking a value leaves no stale pieces readable', (await s.getItem('sb-x-auth-token')) === 'short');
  await s.removeItem('sb-x-auth-token');
  check('remove clears everything', secure.m.size === 0 && (await s.getItem('sb-x-auth-token')) === null);
}
{ // existing install: the plain value is moved, the person stays signed in
  const secure = mem(), plain = mem();
  plain.m.set('sb-x-auth-token', big);
  const s = createChunkedStorage({ secure, plain });
  check('the old plain session is still found after the update', (await s.getItem('sb-x-auth-token')) === big);
  check('and has been moved into secure storage', secure.m.size > 0 && !plain.m.has('sb-x-auth-token'));
  check('second read comes from secure storage', (await s.getItem('sb-x-auth-token')) === big);
}
{ // secure store broken: fall back, never lock the person out
  const secure = mem({ failGet: true, failSet: true }), plain = mem();
  const s = createChunkedStorage({ secure, plain });
  await s.setItem('k', 'v1');
  check('write falls back to the plain store when secure fails', plain.m.get('k') === 'v1');
  check('read falls back to the plain store when secure fails', (await s.getItem('k')) === 'v1');
  plain.m.set('legacy', 'v2');
  check('legacy value is still returned if the move fails', (await s.getItem('legacy')) === 'v2' && plain.m.get('legacy') === 'v2');
}
{ // half-written value is never returned
  const secure = mem(), plain = mem();
  const s = createChunkedStorage({ secure, plain, chunkSize: 300 });
  await s.setItem('k', 'x'.repeat(1000));
  secure.m.delete('k.1');
  check('a value with a missing piece reads as missing, not corrupt', (await s.getItem('k')) === null);
  secure.m.clear(); secure.m.set('k.0', 'abc'); // pieces without the count marker (interrupted write)
  check('pieces without the count marker are ignored', (await s.getItem('k')) === null);
}
{ // empty string and unrelated keys
  const secure = mem(), plain = mem();
  const s = createChunkedStorage({ secure, plain });
  await s.setItem('e', '');
  check('empty value round-trips', (await s.getItem('e')) === '');
  await s.setItem('a', '1'); await s.setItem('b', '2'); await s.removeItem('a');
  check('removing one key leaves another', (await s.getItem('b')) === '2' && (await s.getItem('a')) === null);
}
console.log(`${n - failed}/${n} chunked-storage checks passed`);
if (failed) process.exit(1);
