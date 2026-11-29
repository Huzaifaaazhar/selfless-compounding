/** Web fallback (for previewing the UI in a browser): localStorage. */
const PREFIX = 'compounding:';

export async function readText(name: string): Promise<string | null> {
  try {
    return globalThis.localStorage?.getItem(PREFIX + name) ?? null;
  } catch {
    return null;
  }
}

export async function writeText(name: string, text: string): Promise<void> {
  try {
    globalThis.localStorage?.setItem(PREFIX + name, text);
  } catch {
    // storage full or blocked — data stays in memory for this session
  }
}

export async function removeFile(name: string): Promise<void> {
  try {
    globalThis.localStorage?.removeItem(PREFIX + name);
  } catch {
    // ignore
  }
}

export async function writeCacheFile(name: string, text: string): Promise<string> {
  const blob = new Blob([text], { type: name.endsWith('.csv') ? 'text/csv' : 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  return url;
}

export async function readPickedFile(uri: string): Promise<string> {
  const res = await fetch(uri);
  return res.text();
}
