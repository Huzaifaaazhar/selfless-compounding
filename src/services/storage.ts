/**
 * On-device storage (iOS/Android): plain JSON files in the app's private
 * document directory. Other apps cannot read this directory.
 */
import { File, Paths } from 'expo-file-system';

function fileFor(name: string): File {
  return new File(Paths.document, name);
}

export async function readText(name: string): Promise<string | null> {
  const f = fileFor(name);
  if (!f.exists) return null;
  return f.text();
}

export async function writeText(name: string, text: string): Promise<void> {
  const f = fileFor(name);
  if (!f.exists) f.create();
  await f.write(text);
}

export async function removeFile(name: string): Promise<void> {
  const f = fileFor(name);
  if (f.exists) f.delete();
}

/** Write a temporary file (for sharing an export) and return its URI. */
export async function writeCacheFile(name: string, text: string): Promise<string> {
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  return f.uri;
}

export async function readPickedFile(uri: string): Promise<string> {
  return new File(uri).text();
}
