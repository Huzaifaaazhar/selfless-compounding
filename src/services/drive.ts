/**
 * Google Drive sync (iOS/Android).
 *
 * The phone talks directly to the user's own Google Drive — there is no app
 * server in between. We request only the `drive.appdata` scope: a hidden,
 * app-private folder in the user's Drive. The app cannot see any of the
 * user's other Drive files, and the folder doesn't appear in their Drive UI.
 */
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE_NAME = 'compounding-backup.json';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

export const driveSupported = true;

export interface DriveUser {
  email: string;
  name?: string | null;
}

export interface RemoteFile {
  id: string;
  modifiedTime: string;
  size?: string;
}

let configured = false;
function configure() {
  if (configured) return;
  GoogleSignin.configure({
    scopes: [DRIVE_SCOPE],
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
    offlineAccess: false,
  });
  configured = true;
}

export async function signIn(): Promise<DriveUser | null> {
  configure();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const res = await GoogleSignin.signIn();
    if (!isSuccessResponse(res)) return null; // user cancelled
    const granted = res.data.scopes ?? [];
    if (!granted.includes(DRIVE_SCOPE)) {
      const more = await GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] });
      if (!more) return null;
    }
    return { email: res.data.user.email, name: res.data.user.name };
  } catch (e) {
    if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return null;
    if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
      throw new Error('Google Play Services is not available on this device.');
    }
    throw e;
  }
}

/** Restore a previous session without UI. Returns null if not signed in. */
export async function restoreSession(): Promise<DriveUser | null> {
  configure();
  if (!GoogleSignin.hasPreviousSignIn()) return null;
  try {
    const res = await GoogleSignin.signInSilently();
    if (res.type !== 'success') return null;
    return { email: res.data.user.email, name: res.data.user.name };
  } catch {
    // Offline: the silent sign-in cannot reach Google, but the account is remembered on the phone.
    // Keep sync switched on so it simply catches up once there is a connection.
    const cached = GoogleSignin.getCurrentUser();
    return cached ? { email: cached.user.email, name: cached.user.name } : null;
  }
}

export async function signOut(revoke = false): Promise<void> {
  configure();
  try {
    if (revoke) await GoogleSignin.revokeAccess();
  } finally {
    await GoogleSignin.signOut();
  }
}

async function authedFetch(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  configure();
  const { accessToken } = await GoogleSignin.getTokens();
  const res = await fetch(url, {
    ...init,
    headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401 && retry) {
    await GoogleSignin.clearCachedAccessToken(accessToken);
    return authedFetch(url, init, false);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Google Drive error ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
  }
  return res;
}

export async function findBackup(): Promise<RemoteFile | null> {
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const res = await authedFetch(
    `${API}/files?spaces=appDataFolder&q=${q}&orderBy=modifiedTime desc&pageSize=10&fields=files(id,modifiedTime,size)`,
  );
  const json = (await res.json()) as { files: RemoteFile[] };
  return json.files?.[0] ?? null;
}

export async function downloadBackup(fileId: string): Promise<string> {
  const res = await authedFetch(`${API}/files/${fileId}?alt=media`);
  return res.text();
}

export async function uploadBackup(content: string, existingId?: string): Promise<RemoteFile> {
  if (existingId) {
    const res = await authedFetch(`${UPLOAD}/files/${existingId}?uploadType=media&fields=id,modifiedTime,size`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
    return (await res.json()) as RemoteFile;
  }
  const boundary = `compounding-${Date.now().toString(36)}`;
  const metadata = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--`;
  const res = await authedFetch(`${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime,size`, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return (await res.json()) as RemoteFile;
}

export async function deleteBackup(fileId: string): Promise<void> {
  await authedFetch(`${API}/files/${fileId}`, { method: 'DELETE' });
}
