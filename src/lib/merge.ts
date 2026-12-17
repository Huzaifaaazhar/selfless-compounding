/**
 * Merge two copies of the data (this phone + the copy in Drive).
 * Record-level last-writer-wins: for each id, keep whichever version has the
 * newer `updatedAt`. Deletions are tombstones, so a delete on one phone wins
 * over an older edit on another. Settings merge as one unit.
 */
import { recolorLegacy } from './palette';
import { COLLECTIONS, type AppData, type Entity } from './types';

function mergeList<T extends Entity>(a: T[], b: T[]): T[] {
  const map = new Map<string, T>();
  for (const x of a) map.set(x.id, x);
  for (const y of b) {
    const x = map.get(y.id);
    if (!x || y.updatedAt > x.updatedAt || (y.updatedAt === x.updatedAt && !!y.deleted && !x.deleted)) {
      map.set(y.id, y);
    }
  }
  return [...map.values()];
}

function newer<T extends { updatedAt: number }>(a?: T, b?: T): T | undefined {
  if (!a) return b;
  if (!b) return a;
  return b.updatedAt > a.updatedAt ? b : a;
}

export function mergeData(local: AppData, remote: AppData): AppData {
  const out: AppData = {
    ...local,
    // The salary split is edited as a whole, so the newer copy wins.
    allocation: newer(local.allocation, remote.allocation),
    // Adopt the remote dataset id so every device converges on one identity.
    datasetId: remote.datasetId || local.datasetId,
    settings: remote.settings.updatedAt > local.settings.updatedAt ? remote.settings : local.settings,
  };
  for (const c of COLLECTIONS) {
    (out as any)[c] = mergeList((local[c] ?? []) as Entity[], (remote[c] ?? []) as Entity[]);
  }
  return out;
}

/** True if merging `incoming` into `base` would change anything. */
export function wouldChange(base: AppData, incoming: AppData): boolean {
  if (incoming.settings.updatedAt > base.settings.updatedAt) return true;
  if ((incoming.allocation?.updatedAt ?? 0) > (base.allocation?.updatedAt ?? 0)) return true;
  for (const c of COLLECTIONS) {
    const map = new Map((base[c] as Entity[]).map((x) => [x.id, x.updatedAt]));
    for (const y of incoming[c] as Entity[]) {
      const t = map.get(y.id);
      if (t === undefined || y.updatedAt > t) return true;
    }
  }
  return false;
}

/** Fill in any collections missing from older or hand-edited files. */
export function normalizeData(raw: Partial<AppData> & { settings: AppData['settings'] }): AppData {
  const out = { schemaVersion: 1, datasetId: raw.datasetId ?? '', ...raw } as AppData;
  for (const c of COLLECTIONS) {
    if (!Array.isArray((out as any)[c])) (out as any)[c] = [];
  }
  return recolorLegacy(out);
}

export function isAppData(x: unknown): x is AppData {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return typeof o.settings === 'object' && o.settings !== null && Array.isArray(o.transactions);
}
