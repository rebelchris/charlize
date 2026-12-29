import { existsSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from './plugin.ts';

export interface Loaded {
  readonly id: string;
  readonly plugin: Plugin;
  /** Made by the user, in data/plugins. */
  readonly own: boolean;
}

export interface LoadResult {
  readonly plugins: ReadonlyMap<string, Loaded>;
  /** Plugins that couldn't be loaded, and why. One broken plugin never stops the rest. */
  readonly broken: readonly { id: string; error: string }[];
}

let hooked = false;
/** `import … from 'charlize'` works in a plugin wherever its folder is. */
function hook() {
  if (hooked) return;
  hooked = true;
  const url = new URL('./plugin.ts', import.meta.url).href;
  registerHooks({ resolve: (name, context, next) => (name === 'charlize' ? { url, shortCircuit: true } : next(name, context)) });
}

function check(plugin: Plugin | undefined) {
  if (!plugin || typeof plugin !== 'object') throw new Error('plugin.ts needs `export default definePlugin({ … })`');
  if (!plugin.name || !plugin.description) throw new Error('it needs a name and a description');
  for (const job of plugin.jobs ?? []) {
    if ('every' in job ? !(job.every >= 1) : !/^([01]\d|2[0-3]):[0-5]\d$/.test(job.at)) throw new Error(`job "${job.name}" needs every (1 minute or more) or at, like 07:30`);
  }
  for (const name of Object.keys(plugin.tools ?? {})) if (!/^[a-z0-9_]{1,40}$/.test(name)) throw new Error(`tool "${name}": use lowercase letters, digits and _`);
}

/** Folders with a plugin.ts (or .js), from each place in turn. */
export async function loadPlugins(dirs: readonly { path: string; own: boolean }[]): Promise<LoadResult> {
  hook();
  const plugins = new Map<string, Loaded>();
  const broken: { id: string; error: string }[] = [];
  for (const { path, own } of dirs) {
    if (!existsSync(path)) continue;
    for (const id of readdirSync(path).sort()) {
      const file = ['plugin.ts', 'plugin.js'].map((f) => join(path, id, f)).find((f) => existsSync(f));
      if (!file) continue;
      try {
        if (!/^[a-z][a-z0-9-]{0,29}$/.test(id)) throw new Error('name the folder with lowercase letters, digits and dashes');
        if (plugins.has(id)) throw new Error('there is already a plugin with this name');
        const { default: plugin } = (await import(pathToFileURL(file).href)) as { default?: Plugin };
        check(plugin);
        plugins.set(id, { id, plugin: plugin!, own });
      } catch (err) {
        broken.push({ id, error: (err as Error).message });
      }
    }
  }
  return { plugins, broken };
}
