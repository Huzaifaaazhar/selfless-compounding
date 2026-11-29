/** Web preview: Drive sync is only available in the iOS/Android app. */
import type { DriveUser, RemoteFile } from './drive';

export type { DriveUser, RemoteFile };
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const driveSupported = false;

const unsupported = () => Promise.reject(new Error('Google Drive sync is available in the mobile app.'));

export const signIn = (): Promise<DriveUser | null> => unsupported();
export const restoreSession = async (): Promise<DriveUser | null> => null;
export const signOut = async (_revoke?: boolean): Promise<void> => {};
export const findBackup = (): Promise<RemoteFile | null> => unsupported();
export const downloadBackup = (_id: string): Promise<string> => unsupported();
export const uploadBackup = (_c: string, _id?: string): Promise<RemoteFile> => unsupported();
export const deleteBackup = (_id: string): Promise<void> => unsupported();
