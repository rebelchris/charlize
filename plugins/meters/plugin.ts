import { addDays, bars, button, daysBetween, definePlugin, empty, field, figure, find, form, formatDate, html, isDate, list, newId, row, tool, z, type Context } from 'charlize';

interface Reading {
  on: string;
  value: number;
  /** Prepaid only: what was topped up; `value` is what the meter shows after it. */
  added?: number;
}
export interface Meter {
  id: string;
  name: string;
  unit: string;
  /** Prepaid meters count down to zero; the others only go up. */
  prepaid?: boolean;
  readings: Reading[];
}

const all = (ctx: Context) => ctx.store.get<Meter[]>('meters', []);
const save = (ctx: Context, meters: Meter[]) => ctx.store.set('meters', meters);
const short = (n: number) => n.toLocaleString('en-GB', { maximumFractionDigits: n < 10 ? 1 : 0 });

/** What was used per day between each reading and the one before it. */
export function usage(m: Meter) {
  return m.readings.slice(1).map((r, i) => {
    const before = m.readings[i]!;
    const used = m.prepaid ? before.value + (r.added ?? 0) - r.value : r.value - before.value;
    return { on: r.on, days: daysBetween(before.on, r.on), used, perDay: used / daysBetween(before.on, r.on) };
  });
}

/** Over the last month of readings or so, so one odd week doesn't decide it. */
export function average(m: Meter) {
  const recent = usage(m).filter((u, _, a) => daysBetween(u.on, a.at(-1)!.on) < 30);
  const days = recent.reduce((n, u) => n + u.days, 0);
  return days ? recent.reduce((n, u) => n + u.used, 0) / days : undefined;
}

/** When a prepaid meter gets to zero. */
export function runsOut(m: Meter) {
  const perDay = average(m), last = m.readings.at(-1);
  return m.prepaid && last && perDay && perDay > 0 ? addDays(last.on, Math.floor(last.value / perDay)) : undefined;
}

function addMeter(ctx: Context, i: { name: string; unit: string; prepaid?: boolean }) {
  if (!i.name.trim()) throw new Error('What does it measure?');
  const meter: Meter = { id: newId(), name: i.name.trim(), unit: i.unit.trim() || 'kWh', prepaid: i.prepaid || undefined, readings: [] };
  save(ctx, [...all(ctx), meter]);
  return meter;
}

function addReading(ctx: Context, meter: Meter, r: Reading) {
  if (!Number.isFinite(r.value) || r.value < 0) throw new Error('What does the meter show?');
  if (!isDate(r.on) || r.on > ctx.today) throw new Error('The date should be today or earlier, like 2026-05-01');
  const next: Meter = { ...meter, readings: [...meter.readings.filter((x) => x.on !== r.on), r].sort((a, b) => a.on.localeCompare(b.on)) };
  if (usage(next).some((u) => u.used < 0)) throw new Error(meter.prepaid ? 'That is more than before. Add what you topped up as well.' : 'That is lower than an earlier reading.');
  save(ctx, all(ctx).map((m) => (m.id === meter.id ? next : m)));
  return { perDay: average(next), runsOut: runsOut(next) };
}

function show(ctx: Context, m: Meter) {
  const perDay = average(m), out = runsOut(m), left = out ? daysBetween(ctx.today, out) : undefined;
  const points = usage(m).slice(-14);
  return html`${left !== undefined ? figure(Math.max(0, left), left === 1 ? 'day left' : `days of ${m.name.toLowerCase()} left`) : perDay !== undefined ? figure(short(perDay), `${m.unit} a day`) : empty(m.readings.length ? 'One more reading and this starts counting.' : 'No readings yet.')}
    ${points.length > 1 && bars(points.map((p) => ({ label: formatDate(p.on), value: Math.round(p.perDay * 10) / 10 })), `${m.name} in ${m.unit} a day`)}`;
}

const readingForm = (m: Meter) =>
  form('read', [field('value', `${m.name} reading`, { type: 'number', placeholder: `${m.unit} now`, required: true }), m.prepaid && field('added', 'Topped up', { type: 'number', placeholder: 'Topped up' })], 'Add', { id: m.id });

export default definePlugin({
  name: 'Meters',
  description: 'Electricity, water or gas: what you use a day, and when prepaid runs out.',

  widget(ctx) {
    const meters = all(ctx);
    if (!meters.length) return html`${empty('No meters yet.')}<a href="/p/meters">Add one</a>`;
    return html`${meters.map((m) => html`${meters.length > 1 && html`<h3>${m.name}</h3>`}${show(ctx, m)}${readingForm(m)}`)}`;
  },

  page: (ctx) => html`
    ${form('add', [
      field('name', 'Meter', { show: true, placeholder: 'Electricity', required: true }),
      field('unit', 'Unit', { show: true, placeholder: 'kWh' }),
      field('prepaid', 'Kind', { show: true, options: [['', 'Counts up'], ['yes', 'Prepaid, counts down']] }),
    ], 'Add meter')}
    ${all(ctx).map((m) => html`<section><h2>${m.name}</h2>${show(ctx, m)}
      ${form('read', [field('value', `Reading (${m.unit})`, { show: true, type: 'number', required: true }), field('on', 'On', { show: true, type: 'date', value: ctx.today }), m.prepaid && field('added', 'Topped up', { show: true, type: 'number' })], 'Add reading', { id: m.id })}
      ${list([...m.readings].reverse().slice(0, 30).map((r) => row({ title: `${r.value} ${m.unit}`, sub: r.added ? `${formatDate(r.on)}, topped up ${r.added}` : formatDate(r.on), end: button('unread', 'Delete', { id: m.id, on: r.on }, { quiet: true }) })))}
      ${button('remove', 'Remove meter', { id: m.id }, { quiet: true, confirm: `Remove ${m.name} and all its readings?` })}</section>`)}`,

  actions: {
    add: (ctx, i) => void addMeter(ctx, { name: i.name ?? '', unit: i.unit ?? '', prepaid: i.prepaid === 'yes' }),
    read: (ctx, i) => void addReading(ctx, find(all(ctx), i.id, (m) => m.name), { on: i.on || ctx.today, value: i.value ? Number(i.value) : NaN, added: Number(i.added) || undefined }),
    unread: (ctx, i) => save(ctx, all(ctx).map((m) => (m.id === i.id ? { ...m, readings: m.readings.filter((r) => r.on !== i.on) } : m))),
    remove: (ctx, i) => save(ctx, all(ctx).filter((m) => m.id !== i.id)),
  },

  tools: {
    list: tool({ description: 'Meters with their latest readings, use per day and when prepaid ones run out.', input: z.object({}), run: (ctx) => all(ctx).map((m) => ({ ...m, readings: m.readings.slice(-10), per_day: average(m), runs_out: runsOut(m) })) }),
    add: tool({ description: 'Adds a meter.', input: z.object({ name: z.string(), unit: z.string(), prepaid: z.boolean().optional().describe('True if it counts down to zero') }), run: addMeter }),
    read: tool({
      description: 'Records a meter reading.',
      input: z.object({ meter: z.string(), value: z.number(), on: z.string().optional().describe('YYYY-MM-DD; today if left out'), added: z.number().optional().describe('Prepaid: how much was topped up. The value is what the meter shows after it.') }),
      run: (ctx, i) => addReading(ctx, find(all(ctx), i.meter, (m) => m.name), { on: i.on ?? ctx.today, value: i.value, added: i.added }),
    }),
  },

  brief(ctx) {
    const low = all(ctx).flatMap((m) => {
      const out = runsOut(m);
      return out && daysBetween(ctx.today, out) <= 4 ? [`${m.name} runs out around ${formatDate(out)}`] : [];
    });
    return low.length ? low.join('. ') : undefined;
  },

  demo: (today) => {
    let left = 212;
    const readings = [11, 9, 12, 14, 10, 8, 13, 15, 12, 10].map((perDay, i): Reading => {
      const added = i === 5 ? 100 : undefined;
      left += (added ?? 0) - perDay * 2;
      return { on: addDays(today, (i - 9) * 2), value: left, added };
    });
    return { store: { meters: [{ id: 'e1', name: 'Electricity', unit: 'kWh', prepaid: true, readings }] satisfies Meter[] } };
  },
});
