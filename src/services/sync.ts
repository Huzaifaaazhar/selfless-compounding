/**
 * Sync = download the Drive copy (if any) → decrypt → merge record-by-record
 * with this phone → upload the merged result (encrypted if a passphrase is
 * set). Runs entirely on the phone.
 */
import * as Crypto from 'expo-crypto';
import { createBackup, kdfFrom, openBackup, parseBackup, type BackupFile } from '@/lib/backup';
import { mergeData, wouldChange } from '@/lib/merge';
import type { AppData } from '@/lib/types';
import { downloadBackup, findBackup, uploadBackup } from './drive';
import { getPassphrase } from './secrets';

const random = (n: number) => Crypto.getRandomBytes(n);

export interface SyncResult {
  merged: AppData;
  uploaded: boolean;
  remoteFound: boolean;
  remoteEncrypted: boolean;
}

export async function syncWithDrive(local: AppData, opts: { forceUpload?: boolean; passphrase?: string | null } = {}): Promise<SyncResult> {
  const passphrase = opts.passphrase !== undefined ? opts.passphrase : await getPassphrase();
  const remoteMeta = await findBackup();
  let remoteFile: BackupFile | null = null;
  let merged = local;
  let remoteData: AppData | null = null;

  if (remoteMeta) {
    remoteFile = parseBackup(await downloadBackup(remoteMeta.id));
    // Throws PassphraseRequiredError / WrongPassphraseError for the UI to handle.
    remoteData = await openBackup(remoteFile, passphrase ?? undefined);
    merged = mergeData(local, remoteData);
  }

  const encryptionChanged = !!remoteFile && remoteFile.encrypted !== !!passphrase;
  const needsUpload = !remoteMeta || opts.forceUpload || encryptionChanged || (remoteData ? wouldChange(remoteData, merged) : true);

  if (needsUpload) {
    const file = await createBackup(merged, {
      passphrase: passphrase ?? undefined,
      random,
      kdf: passphrase ? kdfFrom(remoteFile) : undefined,
    });
    await uploadBackup(JSON.stringify(file), remoteMeta?.id);
  }

  return { merged, uploaded: needsUpload, remoteFound: !!remoteMeta, remoteEncrypted: !!remoteFile?.encrypted };
}

/** Check whether a passphrase unlocks the Drive backup (used when setting up a new phone). */
export async function testPassphrase(passphrase: string): Promise<boolean> {
  const meta = await findBackup();
  if (!meta) return true;
  const file = parseBackup(await downloadBackup(meta.id));
  if (!file.encrypted) return true;
  try {
    await openBackup(file, passphrase);
    return true;
  } catch {
    return false;
  }
}

/** Export a local backup file (same format as Drive), optionally encrypted. */
export async function exportBackupJson(data: AppData, passphrase?: string): Promise<string> {
  const file = await createBackup(data, { passphrase, random });
  return JSON.stringify(file);
}
