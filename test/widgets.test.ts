import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays } from '../src/dates.ts';
import type { Context } from '../src/plugin.ts';
import { testApp } from './helpers.ts';

const { app } = await testApp();
const plugin = (id: string) => app.loaded.plugins.get(id)!.plugin;

test('tasks: a repeating one comes back, others go', () => {
  const ctx = app.context('tasks');
  ctx.store.set('tasks', [{ id: 'a', title: 'Bins', due: '2026-04-29', repeat: 7 }, { id: 'b', title: 'Once' }]);
  plugin('tasks').actions!.done!(ctx, { id: 'a' });
  plugin('tasks').actions!.done!(ctx, { id: 'b' });
  assert.deepEqual(ctx.store.get<{ due: string }[]>('tasks', []).map((t) => t.due), ['2026-05-08']);
});

test('garden: enough rain waters what is outside', async () => {
  for (const [mm, watered] of [[7, '2026-04-30'], [2, '2026-04-20']] as const) {
    const ctx: Context = { ...app.context('garden'), place: { name: 'x', lat: 0, lon: 0 }, fetchJson: async <T>() => ({ daily: { time: ['2026-04-30', '2026-05-01'], precipitation_sum: [mm, 0] } }) as T };
    ctx.store.set('plants', [{ id: 'o', name: 'Rose', every: 3, outside: true, watered: '2026-04-20', log: [] }, { id: 'i', name: 'Fern', every: 3, watered: '2026-04-20', log: [] }]);
    await plugin('garden').jobs![0]!.run(ctx);
    assert.deepEqual(ctx.store.get<{ watered: string }[]>('plants', []).map((p) => p.watered), [watered, '2026-04-20']);
  }
});

test('people: birthdays wrap round the year, and 29 February has one every year', async () => {
  const { nextBirthday } = await import('../plugins/people/plugin.ts');
  assert.equal(nextBirthday('1990-01-02', '2026-12-29'), '2027-01-02');
  assert.equal(nextBirthday('05-01', '2026-05-01'), '2026-05-01');
  assert.equal(nextBirthday('02-29', '2026-01-10'), '2026-03-01');
  assert.equal(nextBirthday('02-29', '2027-06-10'), '2028-02-29');
});

test('notes: ticking a box changes only that line', () => {
  const ctx = app.context('notes');
  ctx.store.set('notes', [{ id: 'n', title: 'List', text: 'Buy:\n[ ] milk\n[x] eggs' }]);
  plugin('notes').actions!.tick!(ctx, { id: 'n', line: '1' });
  assert.equal(ctx.store.get<{ text: string }[]>('notes', [])[0]!.text, 'Buy:\n[x] milk\n[x] eggs');
});

test('sites: one hiccup is quiet, two in a row and the recovery are not', async () => {
  const sent: string[] = [];
  let up = true;
  const ctx: Context = { ...app.context('sites'), settings: { urls: 'https://example.com' }, notify: async (t) => void sent.push(t), fetch: async () => new Response('', { status: up ? 200 : 500 }) };
  for (const state of [true, false, true, false, false, false, true]) {
    up = state;
    await plugin('sites').jobs![0]!.run(ctx);
  }
  assert.deepEqual(sent, ['example.com is down: it answered 500.', 'example.com is back up.']);
});

test('home assistant: only what was picked, and only things that are safe to switch', async () => {
  const calls: string[] = [];
  const ctx: Context = { ...app.context('home-assistant'), settings: { url: 'http://ha', token: 't', entities: 'light.a\nlock.door' }, fetch: async (url) => (calls.push(url), Response.json([])) };
  const turn = plugin('home-assistant').actions!.turn!;
  await turn(ctx, { id: 'light.a', to: 'on' });
  await assert.rejects(async () => turn(ctx, { id: 'lock.door', to: 'off' }), /can’t be switched/);
  await assert.rejects(async () => turn(ctx, { id: 'light.other', to: 'on' }), /can’t be switched/);
  assert.deepEqual(calls, ['http://ha/api/services/light/turn_on']);
});

test('dates', () => assert.equal(addDays('2026-02-27', 2), '2026-03-01'));
