import assert from 'node:assert/strict';
import { test } from 'node:test';
import { messages } from '../src/app.ts';
import { tick } from '../src/scheduler.ts';
import { testApp } from './helpers.ts';

test('reminders and the brief are sent once, also after a restart or a late start', async () => {
  let now = new Date('2026-05-01T06:59:00Z');
  const { app, dataDir } = await testApp({ widgets: ['tasks'], now: () => now });
  app.context('tasks').store.set('tasks', [{ id: 'a', title: 'Call Ravi', due: '2026-05-01', time: '15:00' }]);
  const sent = () => messages(app.core).map((m) => m.text);

  await tick(app);
  assert.deepEqual(sent(), []);
  now = new Date('2026-05-01T07:25:00Z'); // the computer slept through 07:00
  await tick(app);
  await tick(app);
  assert.deepEqual(sent(), ['To do: Call Ravi at 15:00']);

  now = new Date('2026-05-01T15:00:30Z');
  await tick(app);
  const again = await testApp({ dataDir, widgets: ['tasks'], now: () => now });
  await tick(again.app);
  assert.deepEqual(sent().slice(1), ['Reminder: Call Ravi']);
});

test('a time follows the household’s own time zone', async () => {
  const { app } = await testApp({ widgets: ['tasks'], now: () => new Date('2026-05-01T22:30:00Z'), config: { timeZone: 'Pacific/Auckland' } });
  assert.equal(app.context('tasks').today, '2026-05-02');
  assert.equal(app.context('tasks').time, '10:30');
});
