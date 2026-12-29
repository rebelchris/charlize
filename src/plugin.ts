/** Everything a plugin needs: import { definePlugin, html, z } from 'charlize' */
import type { z } from 'zod';
import type { Html } from './html.ts';

export { z } from 'zod';
export { html, raw, Html, type Part } from './html.ts';
export { addDays, daysBetween, formatDate, isDate, relative, weekday } from './dates.ts';
export { bars, button, empty, field, figure, form, list, row, tick } from './ui.ts';

export interface Place {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
}

/** The plugin's own JSON file in data/store. */
export interface Store {
  get<T>(key: string, fallback: T): T;
  set(key: string, value: unknown): void;
}

export interface Context {
  readonly store: Store;
  /** What the user filled in for this plugin's `settings`; missing ones are ''. */
  readonly settings: Readonly<Record<string, string>>;
  readonly now: Date;
  /** Today where the user lives, like 2026-05-01. */
  readonly today: string;
  /** The time where the user lives, like 07:30. */
  readonly time: string;
  readonly timeZone: string;
  /** Where the user lives, if they said. */
  readonly place?: Place;
  /** GET some JSON, kept in memory for `minutes` (10 by default; 0 to always fetch). */
  fetchJson<T>(url: string, opts?: { minutes?: number; headers?: Record<string, string> }): Promise<T>;
  /** Any request, with a ten second limit. */
  fetch(url: string, init?: RequestInit): Promise<Response>;
  /** Sends the user a message, in Chat and on Telegram if it's connected. */
  notify(text: string): Promise<void>;
}

type Maybe<T> = T | Promise<T>;

export interface Setting {
  readonly label: string;
  readonly placeholder?: string;
  /** Kept out of the settings page once saved. */
  readonly secret?: boolean;
  /** A bigger box, for one thing per line. */
  readonly lines?: boolean;
  readonly options?: readonly (readonly [value: string, label: string])[];
}

export interface Tool<T extends z.ZodObject = z.ZodObject> {
  /** Tells the assistant what it does and when to use it. */
  readonly description: string;
  readonly input: T;
  /** The answer goes back to the assistant. Throw an Error to say what went wrong. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  run(ctx: Context, input: any): Maybe<unknown>;
}

export type Job = {
  readonly name: string;
  run(ctx: Context): Maybe<void>;
} & (
  | { /** Every so many minutes. */ readonly every: number }
  | { /** Once a day, like 07:30. */ readonly at: string; /** Only on this day; 0 = Sunday. */ readonly weekday?: number }
);

export interface Plugin {
  readonly name: string;
  /** One sentence, shown where people choose widgets. */
  readonly description: string;
  readonly settings?: Readonly<Record<string, Setting>>;
  /** The card on the home page. */
  widget?(ctx: Context): Maybe<Html>;
  /** A page of its own; the card's title links to it. */
  page?(ctx: Context): Maybe<Html>;
  /** What buttons and forms can do. Throw an Error to show its message. */
  readonly actions?: Readonly<Record<string, (ctx: Context, input: Record<string, string>) => Maybe<void>>>;
  /** What the assistant can do. */
  readonly tools?: Readonly<Record<string, Tool>>;
  /** A line or two for the morning brief, or nothing. */
  brief?(ctx: Context): Maybe<string | undefined>;
  readonly jobs?: readonly Job[];
  /** Made-up data for `npm run demo` and the tests. `fetch` answers addresses that contain the key. */
  demo?(today: string): { store?: Record<string, unknown>; settings?: Record<string, string>; fetch?: Record<string, unknown> };
}

export const definePlugin = (plugin: Plugin) => plugin;

/** Types `input` from the schema. */
export const tool = <T extends z.ZodObject>(t: { description: string; input: T; run(ctx: Context, input: z.output<T>): Maybe<unknown> }): Tool<T> => t;

/** A short id for something in the store. */
export const newId = () => Math.random().toString(36).slice(2, 8);

/** Finds something by id, or by name when that fits only one. Handy for tools. */
export function find<T extends { id: string }>(items: readonly T[], idOrName: string | undefined, name: (item: T) => string): T {
  const q = (idOrName ?? '').trim().toLowerCase();
  const exact = items.find((x) => x.id === q) ?? items.find((x) => name(x).toLowerCase() === q);
  if (exact) return exact;
  const close = q ? items.filter((x) => name(x).toLowerCase().includes(q)) : [];
  if (close.length === 1) return close[0]!;
  throw new Error(close.length ? `"${idOrName}" fits ${close.map(name).join(', ')}` : `Nothing called "${idOrName}"`);
}
