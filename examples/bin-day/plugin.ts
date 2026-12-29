import {
  addDays, daysBetween, definePlugin, figure, tool, weekday, z,
  type Context,
} from 'charlize';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday',
  'Thursday', 'Friday', 'Saturday'];

function next({ settings, today }: Context) {
  const away = Number(settings.day) - weekday(today);
  return addDays(today, (away + 7) % 7);
}
const daysLeft = (ctx: Context) => daysBetween(ctx.today, next(ctx));

export default definePlugin({
  name: 'Bin day',
  description: 'When the bins go out.',
  settings: {
    day: {
      label: 'Collected on',
      options: DAYS.map((name, i) => [String(i), name]),
    },
  },

  widget(ctx) {
    const days = daysLeft(ctx);
    if (days === 0) return figure('Today', 'is bin day');
    return figure(days, `${days === 1 ? 'day' : 'days'} to bin day`);
  },

  tools: {
    next: tool({
      description: 'When the bins are collected next.',
      input: z.object({}),
      run: next,
    }),
  },

  jobs: [{
    name: 'tonight',
    at: '19:00',
    async run(ctx) {
      if (daysLeft(ctx) === 1) await ctx.notify('Bins out tonight!');
    },
  }],

  demo: (today) => ({
    settings: { day: String((weekday(today) + 2) % 7) },
  }),
});
