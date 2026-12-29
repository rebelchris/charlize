import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { defaults, openConfig, type Config, type ConfigFile } from './config.ts';
import { loadPlugins } from './plugins.ts';
import { startScheduler } from './scheduler.ts';
import { createHttp } from './server.ts';
import { createTelegram } from './telegram.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const demo = process.argv.includes('--demo');
const dataDir = resolve(process.env.DATA_DIR ?? `${root}/data`);
const port = Number(process.env.PORT ?? 8790);
// Only this computer, unless you say so: HOST=0.0.0.0 opens it to your network.
const host = process.env.HOST ?? '127.0.0.1';

const loaded = await loadPlugins([{ path: `${root}/plugins`, own: false }, { path: `${dataDir}/plugins`, own: true }]);
for (const { id, error } of loaded.broken) console.error(`Plugin ${id} couldn't be loaded: ${error}`);

/** The demo keeps everything in memory and never sends anything. */
function demoConfig(): ConfigFile {
  let value: Config = { ...defaults(), ready: true, name: 'Sam', timeZone: 'Europe/Amsterdam', place: { name: 'Utrecht, Netherlands', lat: 52.09, lon: 5.12 }, widgets: ['tasks', 'weather', 'garden', 'meters', 'people', 'home-assistant', 'notes', 'sites'].map((id) => ({ id })) };
  return {
    get value() {
      return value;
    },
    save: (change) => void (value = { ...value, ...change }),
  };
}

const app = createApp({ config: demo ? demoConfig() : openConfig(dataDir), loaded, dataDir, demo });
const telegram = createTelegram(app);
await telegram.restart();
const stop = demo ? () => {} : startScheduler(app);

const server = createHttp(app, telegram);
server.on('error', (err: NodeJS.ErrnoException) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${port} is taken. Try PORT=8791 npm start` : err.message);
  process.exit(1);
});
server.listen(port, host, () => console.log(`\nCharlize is at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/${demo ? '' : `?k=${app.config.value.key}`}\n`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    stop();
    server.close();
    server.closeAllConnections();
    void telegram.stop().finally(() => process.exit(0));
  });
}
