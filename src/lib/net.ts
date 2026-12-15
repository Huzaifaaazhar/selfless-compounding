/**
 * Is this error just "there is no internet right now"? Those are expected for a
 * phone app: they should read as "offline, will retry", never as a failure.
 */
const OFFLINE =
  /network request failed|failed to fetch|network[ _]?error|no internet|offline|internet connection|unable to resolve host|unknown ?host|enotfound|econnrefused|econnreset|etimedout|timed? ?out|socket|connection (was )?(lost|reset|refused|closed|abort)|load failed|aborted|could not connect|not connected to the internet/i;

export function isOfflineError(e: unknown): boolean {
  if (!e) return false;
  const err = e as { name?: string; code?: unknown; message?: unknown };
  if (err.name === 'AbortError') return true;
  const text = `${err.code ?? ''} ${typeof err.message === 'string' ? err.message : String(e)}`;
  return OFFLINE.test(text);
}

/** Wait time before retrying a sync that failed for lack of internet: 1, 2, 4 … capped at 15 minutes. */
export function retryDelayMs(attempt: number): number {
  return Math.min(15 * 60_000, 60_000 * 2 ** Math.max(0, attempt));
}
