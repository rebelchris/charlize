import { addDays, button, daysBetween, definePlugin, empty, field, find, form, formatDate, html, list, newId, relative, row, tool, z, type Context } from 'charlize';

interface Plant {
  id: string;
  name: string;
  spot?: string;
  every: number;
  /** Outside, so rain waters it. */
  outside?: boolean;
  watered: string;
  /** The last few times, newest first. */
  log: { on: string; by: 'you' | 'rain' }[];
}

/** This much rain in a day counts as a watering. */
const ENOUGH_RAIN = 6;

const all = (ctx: Context) => ctx.store.get<Plant[]>('plants', []);
const save = (ctx: Context, plants: Plant[]) => ctx.store.set('plants', plants);
const next = (p: Plant) => addDays(p.watered, p.every);
const byNext = (plants: Plant[]) => [...plants].sort((a, b) => next(a).localeCompare(next(b)));

function water(ctx: Context, ids: readonly string[], on = ctx.today, by: 'you' | 'rain' = 'you') {
  save(ctx, all(ctx).map((p) => (ids.includes(p.id) ? { ...p, watered: on > p.watered ? on : p.watered, log: [{ on, by }, ...p.log.filter((l) => l.on !== on)].slice(0, 10) } : p)));
}

function add(ctx: Context, i: { name: string; spot?: string; every: number; outside?: boolean }) {
  if (!i.name.trim()) throw new Error('Which plant is it?');
  if (!(Number.isInteger(i.every) && i.every > 0)) throw new Error('Water every how many days?');
  const plant: Plant = { id: newId(), name: i.name.trim(), spot: i.spot?.trim() || undefined, every: i.every, outside: i.outside || undefined, watered: ctx.today, log: [] };
  save(ctx, [...all(ctx), plant]);
  return plant;
}

const line = (ctx: Context, p: Plant) => {
  const due = next(p) <= ctx.today;
  return row({ title: p.name, sub: due ? `last watered ${relative(p.watered, ctx.today)}` : [p.spot, `water ${relative(next(p), ctx.today)}`].filter(Boolean).join(', '), due, end: button('water', 'Water', { id: p.id }, { quiet: !due }) });
};

export default definePlugin({
  name: 'Garden',
  description: 'When each plant needs water. Rain counts too.',

  widget(ctx) {
    const plants = byNext(all(ctx));
    if (!plants.length) return html`${empty('No plants yet.')}<a href="/p/garden">Add your first plant</a>`;
    return list(plants.slice(0, 5).map((p) => line(ctx, p)));
  },

  page: (ctx) => html`
    ${form('add', [
      field('name', 'Plant', { show: true, required: true }),
      field('spot', 'Where', { show: true, placeholder: 'Kitchen window' }),
      field('every', 'Water every … days', { show: true, type: 'number', value: 7, step: '1' }),
      field('outside', 'Gets rain', { show: true, options: [['', 'No, inside'], ['yes', 'Yes, outside']] }),
    ], 'Add plant')}
    ${list(byNext(all(ctx)).map((p) => [
      line(ctx, p),
      html`<li><details><summary>Watering history</summary><p>${p.log.length ? p.log.map((l) => `${formatDate(l.on)}${l.by === 'rain' ? ' (rain)' : ''}`).join(', ') : 'Not watered since it was added.'}</p>${button('remove', 'Remove plant', { id: p.id }, { quiet: true, confirm: `Remove ${p.name}?` })}</details></li>`,
    ]))}`,

  actions: {
    add: (ctx, i) => void add(ctx, { name: i.name ?? '', spot: i.spot, every: Number(i.every), outside: i.outside === 'yes' }),
    water: (ctx, i) => water(ctx, [i.id ?? '']),
    remove: (ctx, i) => save(ctx, all(ctx).filter((p) => p.id !== i.id)),
  },

  tools: {
    list: tool({ description: 'All plants: where they are, when they were watered and when they need water again.', input: z.object({}), run: (ctx) => byNext(all(ctx)).map((p) => ({ ...p, next_water: next(p) })) }),
    water: tool({
      description: 'Records that plants were watered.',
      input: z.object({ plants: z.array(z.string()).describe('Ids or names'), on: z.iso.date().optional().describe('YYYY-MM-DD; today if left out') }),
      run(ctx, i) {
        const plants = i.plants.map((p) => find(all(ctx), p, (x) => x.name));
        water(ctx, plants.map((p) => p.id), i.on);
        return `Watered: ${plants.map((p) => p.name).join(', ')}`;
      },
    }),
    add: tool({
      description: 'Adds a plant. If the user gives no interval, suggest a sensible one for the plant.',
      input: z.object({ name: z.string(), spot: z.string().optional(), every: z.number().int().describe('Days between waterings'), outside: z.boolean().optional().describe('Rain reaches it') }),
      run: add,
    }),
    change: tool({
      description: "Changes a plant's name, spot or watering interval.",
      input: z.object({ plant: z.string(), name: z.string().optional(), spot: z.string().optional(), every: z.number().int().positive().optional(), outside: z.boolean().optional() }),
      run(ctx, { plant, ...change }) {
        const old = find(all(ctx), plant, (x) => x.name);
        const now = { ...old, ...Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) } as Plant;
        save(ctx, all(ctx).map((p) => (p.id === old.id ? now : p)));
        return now;
      },
    }),
  },

  brief(ctx) {
    const due = byNext(all(ctx)).filter((p) => next(p) <= ctx.today);
    return due.length ? `Water: ${due.map((p) => p.name).join(', ')}` : undefined;
  },

  jobs: [
    {
      name: 'rain',
      at: '06:00',
      async run(ctx) {
        const outside = all(ctx).filter((p) => p.outside);
        if (!ctx.place || !outside.length) return;
        const { lat, lon } = ctx.place;
        const data = await ctx.fetchJson<{ daily: { time: string[]; precipitation_sum: (number | null)[] } }>(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&timezone=${encodeURIComponent(ctx.timeZone)}&daily=precipitation_sum&past_days=1&forecast_days=1`,
          { minutes: 0 },
        );
        const yesterday = data.daily.time.findIndex((d) => daysBetween(d, ctx.today) === 1);
        if ((data.daily.precipitation_sum[yesterday] ?? 0) >= ENOUGH_RAIN) water(ctx, outside.map((p) => p.id), addDays(ctx.today, -1), 'rain');
      },
    },
  ],

  demo: (today) => ({
    store: {
      plants: [
        { id: 'p1', name: 'Monstera', spot: 'living room', every: 8, watered: addDays(today, -8), log: [{ on: addDays(today, -8), by: 'you' }] },
        { id: 'p2', name: 'Tomatoes', spot: 'raised bed', every: 2, outside: true, watered: addDays(today, -2), log: [{ on: addDays(today, -2), by: 'rain' }] },
        { id: 'p3', name: 'Basil', spot: 'kitchen window', every: 3, watered: addDays(today, -2), log: [] },
        { id: 'p4', name: 'Lemon tree', spot: 'patio', every: 6, outside: true, watered: addDays(today, -1), log: [] },
      ] satisfies Plant[],
    },
  }),
});
