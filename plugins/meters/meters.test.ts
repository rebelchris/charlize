import assert from 'node:assert/strict';
import { test } from 'node:test';
import { testApp } from '../../test/helpers.ts';

test('works out use per day and when prepaid runs out', async () => {
  const { app } = await testApp({ widgets: ['meters'] });
  const { average, runsOut, usage } = await import('./plugin.ts');
  assert.ok(app);
  const water = { id: 'w', name: 'Water', unit: 'l', readings: [{ on: '2026-04-01', value: 100 }, { on: '2026-04-03', value: 140 }] };
  assert.deepEqual(usage(water).map((u) => u.perDay), [20]);
  assert.equal(runsOut(water), undefined);
  // 50 left, topped up 100 and used 10 a day for five days: the meter shows 100.
  const power = { ...water, prepaid: true, readings: [{ on: '2026-04-01', value: 50 }, { on: '2026-04-06', value: 100, added: 100 }] };
  assert.equal(average(power), 10);
  assert.equal(runsOut(power), '2026-04-16');
});

test('refuses readings that can’t be right', async () => {
  const { app } = await testApp({ widgets: ['meters'] });
  const ctx = app.context('meters'), { actions } = app.loaded.plugins.get('meters')!.plugin;
  await actions!.add!(ctx, { name: 'Power', unit: 'kWh', prepaid: 'yes' });
  await actions!.read!(ctx, { id: 'power', value: '20', on: '2026-04-28' });
  assert.throws(() => actions!.read!(ctx, { id: 'power', value: '90' }), /topped up/);
  assert.throws(() => actions!.read!(ctx, { id: 'power', value: '' }), /What does the meter show/);
  assert.throws(() => actions!.read!(ctx, { id: 'power', value: '9', on: '2026-06-01' }), /today or earlier/);
});
