/**
 * Backup file format + optional passphrase encryption.
 *
 * With encryption on, the backup is sealed on the phone with AES-256-GCM
 * using a key derived from the user's passphrase (scrypt). Only ciphertext is
 * uploaded to Drive, so neither Google nor the app developer can read it.
 * Without the passphrase, the data cannot be recovered — by design.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { isAppData, normalizeData } from './merge';
import type { AppData } from './types';

export const BACKUP_FORMAT = 'compounding-backup';

export interface KdfParams {
  name: 'scrypt';
  N: number;
  r: number;
  p: number;
  salt: string; // base64
}

export interface PlainBackup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  encrypted: false;
  savedAt: number;
  data: AppData;
}

export interface EncryptedBackup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  encrypted: true;
  savedAt: number;
  kdf: KdfParams;
  nonce: string; // base64
  ciphertext: string; // base64
}

export type BackupFile = PlainBackup | EncryptedBackup;

export type RandomBytes = (n: number) => Uint8Array;

/** Defaults tuned to take ~1s on a mid-range phone. */
export const DEFAULT_KDF = { N: 2 ** 14, r: 8, p: 1 } as const;

/* ---------------- UTF-8 (no dependency on TextEncoder/TextDecoder) ---------------- */

export function utf8ToBytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 < 0xe000) {
        c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function bytesToUtf8(b: Uint8Array): string {
  let out = '';
  let chunk: number[] = [];
  const flush = () => {
    out += String.fromCharCode(...chunk);
    chunk = [];
  };
  for (let i = 0; i < b.length; ) {
    const x = b[i++];
    let c: number;
    if (x < 0x80) c = x;
    else if (x < 0xe0) c = ((x & 31) << 6) | (b[i++] & 63);
    else if (x < 0xf0) c = ((x & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else c = ((x & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    if (c >= 0x10000) {
      c -= 0x10000;
      chunk.push(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else chunk.push(c);
    if (chunk.length > 4096) flush();
  }
  flush();
  return out;
}

/* ---------------- base64 (no dependency on atob/btoa) ---------------- */
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i] << 16;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + '=';
  }
  return out;
}

export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const len = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(len);
  let buf = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = B64_LOOKUP[clean.charCodeAt(i)];
    if (v < 0) continue;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      if (o < len) out[o++] = (buf >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

/* ---------------- key derivation + cache ---------------- */

const keyCache = new Map<string, Uint8Array>();

export async function deriveKey(passphrase: string, kdf: KdfParams): Promise<Uint8Array> {
  const cacheKey = `${kdf.salt}|${kdf.N}|${kdf.r}|${kdf.p}|${passphrase}`;
  const hit = keyCache.get(cacheKey);
  if (hit) return hit;
  const key = await scryptAsync(utf8ToBytes(passphrase.normalize('NFKC')), fromBase64(kdf.salt), {
    N: kdf.N,
    r: kdf.r,
    p: kdf.p,
    dkLen: 32,
    asyncTick: 10,
  });
  keyCache.clear(); // keep at most one key in memory
  keyCache.set(cacheKey, key);
  return key;
}

export function clearKeyCache() {
  keyCache.clear();
}

/* ---------------- seal / open ---------------- */

export async function createBackup(
  data: AppData,
  opts: { passphrase?: string; random: RandomBytes; kdf?: KdfParams; now?: number },
): Promise<BackupFile> {
  const savedAt = opts.now ?? Date.now();
  if (!opts.passphrase) {
    return { format: BACKUP_FORMAT, version: 1, encrypted: false, savedAt, data };
  }
  const kdf: KdfParams = opts.kdf ?? { name: 'scrypt', ...DEFAULT_KDF, salt: toBase64(opts.random(16)) };
  const key = await deriveKey(opts.passphrase, kdf);
  const nonce = opts.random(12);
  const aad = utf8ToBytes(`${BACKUP_FORMAT}:1`);
  const ct = gcm(key, nonce, aad).encrypt(utf8ToBytes(JSON.stringify(data)));
  return {
    format: BACKUP_FORMAT,
    version: 1,
    encrypted: true,
    savedAt,
    kdf,
    nonce: toBase64(nonce),
    ciphertext: toBase64(ct),
  };
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not unlock this backup.');
    this.name = 'WrongPassphraseError';
  }
}

export class PassphraseRequiredError extends Error {
  constructor() {
    super('This backup is encrypted. Enter your backup passphrase.');
    this.name = 'PassphraseRequiredError';
  }
}

export function parseBackup(json: string): BackupFile {
  const obj = JSON.parse(json);
  if (obj && obj.format === BACKUP_FORMAT) return obj as BackupFile;
  // Accept a bare AppData export too.
  if (isAppData(obj)) return { format: BACKUP_FORMAT, version: 1, encrypted: false, savedAt: Date.now(), data: obj };
  throw new Error('This file is not a Compounding backup.');
}

export async function openBackup(file: BackupFile, passphrase?: string): Promise<AppData> {
  if (!file.encrypted) return normalizeData(file.data);
  if (!passphrase) throw new PassphraseRequiredError();
  const key = await deriveKey(passphrase, file.kdf);
  const aad = utf8ToBytes(`${BACKUP_FORMAT}:1`);
  let plain: Uint8Array;
  try {
    plain = gcm(key, fromBase64(file.nonce), aad).decrypt(fromBase64(file.ciphertext));
  } catch {
    throw new WrongPassphraseError();
  }
  const data = JSON.parse(bytesToUtf8(plain));
  if (!isAppData(data)) throw new Error('Backup is damaged.');
  return normalizeData(data);
}

/** Reuse the existing salt when re-encrypting so the cached key stays valid. */
export function kdfFrom(file: BackupFile | null): KdfParams | undefined {
  return file && file.encrypted ? file.kdf : undefined;
}
