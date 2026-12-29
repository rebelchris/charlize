import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Store } from './plugin.ts';

export function readJson<T>(file: string, fallback: T): T {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return fallback;
    throw err;
  }
  // A damaged file stops here on purpose: carrying on with nothing would overwrite it.
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${file} isn't valid JSON. Fix it or put back a backup.`);
  }
}

/** Written next to it first, so a crash halfway never leaves half a file. Only this user can read it. */
export function writeJson(file: string, value: unknown) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

export function openStore(file: string): Store {
  return {
    get: (key, fallback) => {
      const all = readJson<Record<string, unknown>>(file, {});
      return Object.hasOwn(all, key) ? (all[key] as typeof fallback) : fallback;
    },
    set: (key, value) => writeJson(file, { ...readJson<Record<string, unknown>>(file, {}), [key]: value }),
  };
}

/** Lives in memory: for the demo and tests. */
export function memoryStore(start: Record<string, unknown> = {}): Store {
  const all = structuredClone(start);
  return {
    get: (key, fallback) => (Object.hasOwn(all, key) ? structuredClone(all[key] as typeof fallback) : fallback),
    set: (key, value) => void (all[key] = structuredClone(value)),
  };
}
