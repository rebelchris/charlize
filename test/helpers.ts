import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.ts';
import { openConfig, type Config } from '../src/config.ts';
import { loadPlugins } from '../src/plugins.ts';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const NOW = new Date('2026-05-01T08:00:00Z');

export async function testApp(o: { widgets?: string[]; demo?: boolean; now?: () => Date; config?: Partial<Config>; dataDir?: string } = {}) {
  const dataDir = o.dataDir ?? mkdtempSync(join(tmpdir(), 'charlize-'));
  const loaded = await loadPlugins([{ path: join(root, 'plugins'), own: false }, { path: join(root, 'examples'), own: false }, { path: join(dataDir, 'plugins'), own: true }]);
  const config = openConfig(dataDir);
  config.save({ ready: true, timeZone: 'UTC', widgets: (o.widgets ?? [...loaded.plugins.keys()]).map((id) => ({ id })), ...o.config });
  const app = createApp({ config, loaded, dataDir, demo: o.demo, now: o.now ?? (() => NOW), log: () => {} });
  return { app, dataDir };
}
