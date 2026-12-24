/**
 * Key/value storage that keeps values in a "secure" store (phone keychain / Android keystore) when it can, in pieces small
 * enough for the keychain (some iOS versions reject values over ~2048 bytes), and falls back to a plain store when the secure
 * store is unavailable or fails, so nobody is ever locked out of the app by a storage problem.
 *
 * Existing installs: a value found only in the legacy (plain) store is copied into the secure store on first read, and the
 * plain copy is removed once that succeeds, so people stay signed in across the update.
 *
 * Pure (stores are injected) so it is unit-tested in Node (scripts/test-chunked-storage.mjs).
 */
export type KeyValueStore = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export function createChunkedStorage(opts: { secure: KeyValueStore; plain: KeyValueStore; chunkSize?: number }): KeyValueStore {
  const { secure, plain } = opts;
  const size = Math.max(256, opts.chunkSize ?? 1500);
  const countKey = (k: string) => `${k}.n`;
  const partKey = (k: string, i: number) => `${k}.${i}`;

  async function readSecure(key: string): Promise<string | null> {
    const raw = await secure.getItem(countKey(key));
    if (raw == null) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > 64) return null;
    let out = '';
    for (let i = 0; i < n; i += 1) {
      const part = await secure.getItem(partKey(key, i));
      if (part == null) return null; // incomplete: treat as missing rather than return a corrupt value
      out += part;
    }
    return out;
  }

  async function removeSecure(key: string): Promise<void> {
    const raw = await secure.getItem(countKey(key));
    const n = raw == null ? 0 : Number(raw);
    await secure.removeItem(countKey(key));
    for (let i = 0; Number.isInteger(n) && i < Math.min(n, 64); i += 1) await secure.removeItem(partKey(key, i));
  }

  async function writeSecure(key: string, value: string): Promise<void> {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i += size) parts.push(value.slice(i, i + size));
    if (parts.length === 0) parts.push('');
    const oldRaw = await secure.getItem(countKey(key));
    const oldN = oldRaw == null ? 0 : Number(oldRaw);
    for (let i = 0; i < parts.length; i += 1) await secure.setItem(partKey(key, i), parts[i]);
    await secure.setItem(countKey(key), String(parts.length)); // written last: a half-written value is never read
    // a shorter value than before: drop the pieces that are no longer part of it
    for (let i = parts.length; Number.isInteger(oldN) && i < Math.min(oldN, 64); i += 1) await secure.removeItem(partKey(key, i));
  }

  return {
    async getItem(key) {
      try {
        const v = await readSecure(key);
        if (v != null) return v;
      } catch {
        return plain.getItem(key);
      }
      const legacy = await plain.getItem(key);
      if (legacy != null) {
        try {
          await writeSecure(key, legacy);
          if ((await readSecure(key)) === legacy) await plain.removeItem(key);
        } catch {
          /* keep the plain copy; try again next time */
        }
      }
      return legacy;
    },
    async setItem(key, value) {
      try {
        await writeSecure(key, value);
        await plain.removeItem(key);
        return;
      } catch {
        /* fall back below */
      }
      await plain.setItem(key, value);
    },
    async removeItem(key) {
      try {
        await removeSecure(key);
      } catch {
        /* ignore */
      }
      await plain.removeItem(key);
    },
  };
}
