import { join } from 'node:path';
import type { ConfigFile } from './config.ts';
import { localDate, localTime } from './dates.ts';
import type { Context, Plugin, Store } from './plugin.ts';
import type { Loaded, LoadResult } from './plugins.ts';
import { memoryStore, openStore } from './store.ts';

export interface App {
  readonly config: ConfigFile;
  readonly loaded: LoadResult;
  readonly demo: boolean;
  /** Charlize's own notes: the chat, what was sent, which jobs ran. */
  readonly core: Store;
  readonly now: () => Date;
  /** Plugins that are switched on, in order. */
  enabled(): Loaded[];
  context(id: string): Context;
  notify(text: string): Promise<void>;
  /** Set by Telegram once it is connected. */
  send?: (text: string) => Promise<void>;
  log(line: string): void;
}

export interface Message {
  from: 'you' | 'charlize';
  text: string;
  at: string;
}

export const messages = (core: Store) => core.get<Message[]>('messages', []);
export const addMessages = (app: App, ...add: Omit<Message, 'at'>[]) =>
  app.core.set('messages', [...messages(app.core), ...add.map((m) => ({ ...m, at: app.now().toISOString() }))].slice(-200));

export function createApp(opts: { config: ConfigFile; loaded: LoadResult; dataDir: string; demo?: boolean; now?: () => Date; log?: (line: string) => void }): App {
  const { config, loaded, dataDir, demo = false } = opts;
  const now = opts.now ?? (() => new Date());
  const log = opts.log ?? ((line: string) => console.log(`${new Date().toISOString()} ${line}`));
  const today = () => localDate(now(), config.value.timeZone);
  const samples = new Map<string, ReturnType<NonNullable<Plugin['demo']>>>();
  if (demo) for (const { id, plugin } of loaded.plugins.values()) samples.set(id, plugin.demo?.(today()) ?? {});

  const stores = new Map<string, Store>();
  const storeFor = (id: string) => {
    let store = stores.get(id);
    if (!store) stores.set(id, (store = demo ? memoryStore(samples.get(id)?.store) : openStore(join(dataDir, 'store', `${id}.json`))));
    return store;
  };
  const cache = new Map<string, { at: number; value: unknown }>();

  const app: App = {
    config,
    loaded,
    demo,
    core: demo ? memoryStore() : openStore(join(dataDir, 'charlize.json')),
    now,
    log,
    enabled: () => config.value.widgets.flatMap(({ id }) => loaded.plugins.get(id) ?? []),
    context(id) {
      const plugin = loaded.plugins.get(id)?.plugin;
      const settings = Object.fromEntries(Object.keys(plugin?.settings ?? {}).map((k) => [k, config.value.plugins[id]?.[k] ?? samples.get(id)?.settings?.[k] ?? '']));
      const { timeZone, place } = config.value;
      const get: Context['fetch'] = async (url, init) => {
        if (demo) {
          const hit = Object.entries(samples.get(id)?.fetch ?? {}).find(([part]) => url.includes(part));
          return hit ? Response.json(hit[1]) : new Response('Not in the demo', { status: 503 });
        }
        return fetch(url, { signal: AbortSignal.timeout(10_000), ...init });
      };
      return {
        store: storeFor(id),
        settings,
        now: now(),
        today: today(),
        time: localTime(now(), timeZone),
        timeZone,
        place,
        fetch: get,
        async fetchJson<T>(url: string, { minutes = 10, headers }: { minutes?: number; headers?: Record<string, string> } = {}) {
          const key = `${id} ${url}`;
          const kept = cache.get(key);
          if (kept && Date.now() - kept.at < minutes * 60_000) return kept.value as T;
          const res = await get(url, { headers });
          if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
          const value = await res.json();
          if (cache.size > 500) cache.clear();
          if (minutes) cache.set(key, { at: Date.now(), value });
          return value as T;
        },
        notify: (text) => app.notify(text),
      };
    },
    async notify(text) {
      addMessages(app, { from: 'charlize', text });
      await app.send?.(text).catch((err: Error) => log(`telegram: ${err.message}`));
    },
  };
  return app;
}
