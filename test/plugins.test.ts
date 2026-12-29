import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { card, page } from '../src/pages.ts';
import { testApp } from './helpers.ts';

const { app: demo } = await testApp({ demo: true, config: { place: { name: 'Here', lat: 1, lon: 1 } } });
const { app: fresh } = await testApp({ config: { place: undefined } });

test('every plugin in the repo loads', () => assert.deepEqual(demo.loaded.broken, []));

for (const loaded of demo.loaded.plugins.values()) {
  test(`${loaded.id}: works with its demo data, and with none`, async () => {
    for (const app of [demo, fresh]) {
      const out = [await card(app, loaded), loaded.plugin.page && (await page(app, loaded)), await loaded.plugin.brief?.(app.context(loaded.id))].join('\n');
      assert.doesNotMatch(out, /Couldn’t load|undefined|NaN|\[object|action="do:/);
    }
  });
}

test('a plugin of your own loads; broken ones are reported and stop nothing', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'charlize-'));
  const add = (id: string, code: string) => {
    mkdirSync(join(dataDir, 'plugins', id), { recursive: true });
    writeFileSync(join(dataDir, 'plugins', id, 'plugin.ts'), code);
  };
  add('mine', "import { definePlugin, html } from 'charlize';\nexport default definePlugin({ name: 'Mine', description: 'x', widget: () => html`<b>${'<hi>'}</b>` });");
  add('explodes', "import { definePlugin } from 'charlize';\nexport default definePlugin({ name: 'Explodes', description: 'x', widget() { throw new Error('boom'); } });");
  add('typo', 'export default {');
  add('empty', 'export const nothing = 1;');
  add('tasks', 'export default {}');
  const { app } = await testApp({ dataDir, widgets: ['mine', 'explodes'] });
  assert.deepEqual(app.loaded.broken.map((b) => b.id), ['empty', 'tasks', 'typo']);
  const [mine, explodes] = await Promise.all(app.enabled().map((l) => card(app, l)));
  assert.match(mine!.text, /&lt;hi&gt;/);
  assert.match(explodes!.text, /Couldn’t load this: boom/);
});
