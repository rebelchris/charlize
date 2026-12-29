import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Place } from './plugin.ts';
import { readJson, writeJson } from './store.ts';

export const COLOURS = { cobalt: 'Cobalt', bottle: 'Bottle green', oxblood: 'Oxblood', soot: 'Soot' } as const;
export const THEMES = { auto: 'Follow my device', light: 'Light', dark: 'Dark' } as const;
export const MODELS = { 'claude-sonnet-5-6': 'Sonnet 5.6', 'claude-haiku-5-5': 'Haiku 5.5 (cheapest)', 'claude-opus-5-6': 'Opus 5.6 (strongest)' } as const;

export interface WidgetChoice {
  id: string;
  wide?: boolean;
}

export interface Config {
  /** Opens the app; part of the link printed at start. */
  key: string;
  ready: boolean;
  name: string;
  timeZone: string;
  place?: Place;
  colour: keyof typeof COLOURS;
  theme: keyof typeof THEMES;
  /** The plugins that are on, in the order of the home page. */
  widgets: WidgetChoice[];
  plugins: Record<string, Record<string, string>>;
  /** Morning brief, like 07:00; '' is off. */
  brief: string;
  model: keyof typeof MODELS;
  anthropicKey: string;
  telegramToken: string;
  /** The one Telegram chat that may talk to Charlize. */
  telegramChat?: number;
  /** Sent to the bot once, to prove the chat is yours. */
  pairing: string;
}

export const defaults = (): Config => ({
  key: randomBytes(18).toString('base64url'),
  ready: false,
  name: '',
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  colour: 'cobalt',
  theme: 'auto',
  widgets: [],
  plugins: {},
  brief: '07:00',
  model: 'claude-sonnet-5-6',
  anthropicKey: '',
  telegramToken: '',
  pairing: randomBytes(12).toString('hex'),
});

export interface ConfigFile {
  readonly value: Readonly<Config>;
  save(change: Partial<Config>): void;
}

export function openConfig(dataDir: string): ConfigFile {
  const file = join(dataDir, 'config.json');
  let value: Config = { ...defaults(), ...readJson<Partial<Config>>(file, {}) };
  if (!existsSync(file)) writeJson(file, value);
  return {
    get value() {
      return value;
    },
    save(change) {
      value = { ...value, ...change };
      writeJson(file, value);
    },
  };
}
