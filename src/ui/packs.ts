import { parseLevel } from '../core/level';
import type { Level } from '../core/model';
import { parsePackJson } from '../core/pack';
import type { KnotdokuPack, PackLevelEntry } from '../core/pack';
import type { RatingResult, RatingValue } from '../core/rating';
import type { SolverTier } from '../core/solver';
import { validateSolution } from '../core/validation';
import { BUNDLED_PACK_TEXTS } from '../data/bundledPacks';

export type PackSource = 'bundled' | 'imported';

export interface LoadedPack {
  readonly pack: KnotdokuPack;
  readonly source: PackSource;
}

const IDB_NAME = 'knotdoku-packs';
const IDB_STORE = 'packs';
const IMPORTED_FALLBACK_KEY = 'knotdoku.importedPacks.v1';
export const COMPLETION_STORAGE_KEY = 'knotdoku.packCompletion.v1';

export type PackCompletionMap = Record<string, Record<string, true>>;

export function loadBundledPacks(): LoadedPack[] {
  const packs: LoadedPack[] = [];
  const seen = new Set<string>();
  for (const text of BUNDLED_PACK_TEXTS) {
    const result = parsePackJson(text);
    if (!result.ok) continue;
    if (seen.has(result.pack.id)) continue;
    seen.add(result.pack.id);
    packs.push({ pack: result.pack, source: 'bundled' });
  }
  return packs;
}

function openPackDb(): Promise<IDBDatabase | undefined> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(undefined);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(undefined);
      request.onblocked = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

function readFallbackPacks(): KnotdokuPack[] {
  try {
    const raw = window.localStorage.getItem(IMPORTED_FALLBACK_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const packs: KnotdokuPack[] = [];
    for (const candidate of parsed) {
      const wrapped =
        typeof candidate === 'object' && candidate !== null ? JSON.stringify(candidate) : '';
      if (wrapped.length === 0) continue;
      const result = parsePackJson(wrapped);
      if (!result.ok) continue;
      packs.push(result.pack);
    }
    return packs;
  } catch {
    return [];
  }
}

function writeFallbackPacks(packs: readonly KnotdokuPack[]): void {
  window.localStorage.setItem(IMPORTED_FALLBACK_KEY, JSON.stringify(packs));
}

function idbListPacks(db: IDBDatabase): Promise<KnotdokuPack[]> {
  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction(IDB_STORE, 'readonly');
      const request = transaction.objectStore(IDB_STORE).getAll();
      request.onsuccess = () => {
        const rows = Array.isArray(request.result) ? (request.result as unknown[]) : [];
        const packs: KnotdokuPack[] = [];
        for (const row of rows) {
          const result = parsePackJson(JSON.stringify(row));
          if (result.ok) packs.push(result.pack);
        }
        resolve(packs);
      };
      request.onerror = () => reject(request.error ?? new Error('failed to list packs'));
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function idbPutPack(db: IDBDatabase, pack: KnotdokuPack): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction(IDB_STORE, 'readwrite');
      transaction.objectStore(IDB_STORE).put(pack);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('failed to save pack'));
      transaction.onabort = () => reject(transaction.error ?? new Error('failed to save pack'));
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function idbDeletePack(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const transaction = db.transaction(IDB_STORE, 'readwrite');
      transaction.objectStore(IDB_STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('failed to remove pack'));
      transaction.onabort = () => reject(transaction.error ?? new Error('failed to remove pack'));
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export async function loadImportedPacks(): Promise<KnotdokuPack[]> {
  const db = await openPackDb();
  if (db !== undefined) {
    try {
      return await idbListPacks(db);
    } catch {
      // Fall back to localStorage below.
    } finally {
      db.close();
    }
  }
  return readFallbackPacks();
}

export async function saveImportedPack(pack: KnotdokuPack): Promise<void> {
  const db = await openPackDb();
  if (db !== undefined) {
    try {
      await idbPutPack(db, pack);
      return;
    } catch {
      // Fall back to localStorage below.
    } finally {
      db.close();
    }
  }
  const packs = readFallbackPacks();
  const next = packs.filter((candidate) => candidate.id !== pack.id);
  next.push(pack);
  writeFallbackPacks(next);
}

export async function removeImportedPack(id: string): Promise<void> {
  const db = await openPackDb();
  if (db !== undefined) {
    try {
      await idbDeletePack(db, id);
      return;
    } catch {
      // Fall back to localStorage below.
    } finally {
      db.close();
    }
  }
  const packs = readFallbackPacks().filter((candidate) => candidate.id !== id);
  writeFallbackPacks(packs);
}

export function packLevelFromEntry(entry: PackLevelEntry): Level {
  const level = parseLevel(entry.text);
  if (level.puzzle.size !== entry.size) {
    throw new Error(
      `level '${entry.id}' declares size ${entry.size} but contains size ${level.puzzle.size}`,
    );
  }
  if (level.solution !== undefined) {
    const issues = validateSolution(level.puzzle, level.solution);
    if (issues.length > 0) {
      throw new Error(`Invalid pins: ${issues[0]?.message ?? 'solution is not valid'}`);
    }
  }
  return level;
}

export function validateImportedPackLevels(pack: KnotdokuPack): void {
  for (const entry of pack.levels) {
    packLevelFromEntry(entry);
  }
}

export function ratingFromPackLabel(label: string): RatingResult | undefined {
  if (label === 'max (D8.3+)') {
    return {
      status: 'rated',
      rating: 'max',
      max: true,
      steps: [],
      uniqueness: 'unique',
      version: 1,
    };
  }
  if (label === 'D8.1' || label === 'D8.2') {
    return {
      status: 'rated',
      rating: label as RatingValue,
      max: false,
      steps: [],
      uniqueness: 'unique',
      version: 1,
    };
  }
  const match = /^D([0-7])$/.exec(label);
  if (match === null) return undefined;
  const tier = Number(match[1]) as SolverTier;
  return {
    status: 'rated',
    rating: tier,
    max: false,
    steps: [],
    uniqueness: 'unique',
    version: 1,
  };
}

export function readPackCompletions(): PackCompletionMap {
  try {
    const raw = window.localStorage.getItem(COMPLETION_STORAGE_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const result: PackCompletionMap = {};
    for (const [packId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
      const levels: Record<string, true> = {};
      for (const [levelId, done] of Object.entries(value as Record<string, unknown>)) {
        if (done === true) levels[levelId] = true;
      }
      result[packId] = levels;
    }
    return result;
  } catch {
    return {};
  }
}

export function writePackCompletions(completions: PackCompletionMap): void {
  try {
    window.localStorage.setItem(COMPLETION_STORAGE_KEY, JSON.stringify(completions));
  } catch {
    // Storage can be unavailable; completion tracking is best-effort.
  }
}
