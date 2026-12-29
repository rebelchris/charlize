import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createHttp } from '../src/server.ts';
import { testApp } from './helpers.ts';

const { app, dataDir } = await testApp({ widgets: ['tasks', 'home-assistant'] });
const server = createHttp(app, { restart: async () => {}, stop: async () => {} });
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
after(() => server.close());
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const signedIn = { Cookie: `charlize=${app.config.value.key}` };
const post = (path: string, data: Record<string, string>, headers: Record<string, string> = signedIn) =>
  fetch(base + path, { method: 'POST', body: new URLSearchParams(data), headers: { Accept: 'application/json', ...headers }, redirect: 'manual' });

test('nothing opens without the key', async () => {
  for (const path of ['/', '/settings', '/chat', '/p/tasks', '/manifest.webmanifest']) assert.equal((await fetch(base + path)).status, 401, path);
  assert.equal((await fetch(`${base}/?k=wrong`)).status, 401);
  assert.equal((await post('/do/tasks/add', { title: 'x' }, {})).status, 401);
  assert.equal(app.context('tasks').store.get('tasks', []).length, 0);
});

test('the link signs in', async () => {
  const res = await fetch(`${base}/?k=${app.config.value.key}`, { redirect: 'manual' });
  assert.equal(res.status, 303);
  assert.match(res.headers.get('set-cookie')!, /HttpOnly; SameSite=Lax/);
});

test('another site can’t press buttons', async () => {
  assert.equal((await post('/do/tasks/add', { title: 'x' }, { ...signedIn, Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/do/tasks/add', { title: 'x' }, { ...signedIn, Origin: 'null' })).status, 403);
});

test('the setup form works as a plain form: its page lets the browser send where it came from', async () => {
  const page = await fetch(base, { headers: signedIn });
  assert.equal(page.headers.get('referrer-policy'), 'same-origin');
  assert.equal((await post('/do/tasks/add', { title: 'plain' }, { ...signedIn, Accept: 'text/html', Origin: base })).status, 303);
});

test('actions run, and what people type is escaped', async () => {
  assert.equal((await post('/do/tasks/add', { title: '<script>alert(1)</script> action="do:x"' })).status, 200);
  const home = await (await fetch(base, { headers: signedIn })).text();
  assert.match(home, /&lt;script&gt;alert\(1\)&lt;\/script&gt; action=&quot;do:x&quot;/);
  assert.doesNotMatch(home, /<script>alert/);
});

test('an action’s error reaches the user', async () => {
  const res = await post('/do/tasks/add', { title: ' ' });
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'What needs doing?' });
  for (const path of ['/do/tasks/constructor', '/do/garden/water', '/nope']) assert.equal((await post(path, {})).status, 404, path);
});

test('widgets can be turned on, moved and turned off', async () => {
  const change = (id: string, what: string) => post('/settings/widget', { id, do: what });
  await change('garden', 'on');
  await change('garden', 'up');
  await change('garden', 'wide');
  assert.deepEqual(app.config.value.widgets, [{ id: 'tasks' }, { id: 'garden', wide: true }, { id: 'home-assistant' }]);
  await change('garden', 'off');
  assert.deepEqual(app.config.value.widgets.map((w) => w.id), ['tasks', 'home-assistant']);
});

test('secrets are stored for this user only, and never shown again', async () => {
  await post('/settings/plugin/home-assistant', { url: 'http://ha.local', token: 'very-secret', entities: 'light.x' });
  await post('/settings/plugin/home-assistant', { url: 'http://ha.local', token: '', entities: 'light.y' });
  await post('/settings/assistant', { anthropicKey: 'sk-secret', model: 'claude-haiku-5-5', brief: '' });
  assert.deepEqual(app.config.value.plugins['home-assistant'], { url: 'http://ha.local', token: 'very-secret', entities: 'light.y' });
  const page = await (await fetch(`${base}/settings`, { headers: signedIn })).text();
  assert.doesNotMatch(page, /very-secret|sk-secret/);
  assert.equal(statSync(join(dataDir, 'config.json')).mode & 0o777, 0o600);
});
