import { addDays, button, definePlugin, empty, field, find, form, formatDate, html, isDate, list, newId, relative, row, tick, tool, z, type Context } from 'charlize';

interface Task {
  id: string;
  title: string;
  due?: string;
  /** Sends a reminder at this time on the due date. */
  time?: string;
  /** Comes back this many days after it was done. */
  repeat?: number;
  reminded?: string;
}

const all = (ctx: Context) => ctx.store.get<Task[]>('tasks', []);
const save = (ctx: Context, tasks: Task[]) => ctx.store.set('tasks', tasks);
const sorted = (tasks: Task[]) => [...tasks].sort((a, b) => `${a.due ?? '9999'}${a.time ?? '99'}`.localeCompare(`${b.due ?? '9999'}${b.time ?? '99'}`));

function clean(ctx: Context, t: { title?: string; due?: string; time?: string; repeat?: number }) {
  if (t.due && !isDate(t.due)) throw new Error('The date should look like 2026-05-01');
  if (t.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)) throw new Error('The time should look like 15:00');
  if (t.repeat && !(Number.isInteger(t.repeat) && t.repeat > 0)) throw new Error('Repeat is a whole number of days');
  return { due: t.due || (t.time || t.repeat ? ctx.today : undefined), time: t.time || undefined, repeat: t.repeat || undefined };
}

function add(ctx: Context, input: { title: string; due?: string; time?: string; repeat?: number }) {
  const title = input.title.trim();
  if (!title) throw new Error('What needs doing?');
  const task: Task = { id: newId(), title, ...clean(ctx, input) };
  save(ctx, [...all(ctx), task]);
  return task;
}

function done(ctx: Context, id: string) {
  const task = find(all(ctx), id, (t) => t.title);
  save(ctx, all(ctx).flatMap((t) => (t.id !== task.id ? t : t.repeat ? { ...t, due: addDays(ctx.today, t.repeat), reminded: undefined } : [])));
  return task;
}

const when = (t: Task, today: string) => [t.due && relative(t.due, today), t.time, t.repeat && (t.repeat === 1 ? 'every day' : t.repeat === 7 ? 'every week' : `every ${t.repeat} days`)].filter(Boolean).join(', ');
const line = (ctx: Context, t: Task, end?: ReturnType<typeof button>) =>
  row({ start: tick('done', `Done: ${t.title}`, { id: t.id }), title: t.title, sub: when(t, ctx.today), due: !!t.due && t.due <= ctx.today, end });

export default definePlugin({
  name: 'To do',
  description: 'Tasks and chores, with reminders and repeats.',

  widget(ctx) {
    const tasks = sorted(all(ctx));
    return html`${tasks.length ? list(tasks.slice(0, 5).map((t) => line(ctx, t))) : empty('Nothing to do.')}
      ${tasks.length > 5 && html`<a href="/p/tasks">${tasks.length - 5} more</a>`}
      ${form('add', field('title', 'New task', { placeholder: 'Add a task', required: true }), 'Add')}`;
  },

  page: (ctx) => html`
    ${form('add', [
      field('title', 'Task', { show: true, required: true }),
      field('due', 'Due', { show: true, type: 'date' }),
      field('time', 'Remind me at', { show: true, type: 'time' }),
      field('repeat', 'Repeat every … days', { show: true, type: 'number', step: '1' }),
    ], 'Add task')}
    ${list(sorted(all(ctx)).map((t) => line(ctx, t, button('remove', 'Delete', { id: t.id }, { quiet: true, confirm: `Delete “${t.title}”?` }))))}`,

  actions: {
    add: (ctx, i) => void add(ctx, { title: i.title ?? '', due: i.due, time: i.time, repeat: Number(i.repeat) || undefined }),
    done: (ctx, i) => void done(ctx, i.id ?? ''),
    remove: (ctx, i) => save(ctx, all(ctx).filter((t) => t.id !== i.id)),
  },

  tools: {
    list: tool({ description: 'All open tasks, chores and reminders.', input: z.object({}), run: (ctx) => sorted(all(ctx)) }),
    add: tool({
      description: 'Adds a task, chore or reminder. With a time, the user gets a message then.',
      input: z.object({ title: z.string(), due: z.string().optional().describe('YYYY-MM-DD'), time: z.string().optional().describe('HH:MM'), repeat: z.number().int().optional().describe('Comes back this many days after it is done') }),
      run: add,
    }),
    change: tool({
      description: 'Changes a task. Leave out what stays the same.',
      input: z.object({ task: z.string().describe('Its id or title'), title: z.string().optional(), due: z.string().optional(), time: z.string().optional(), repeat: z.number().int().optional() }),
      run(ctx, { task, ...change }) {
        const old = find(all(ctx), task, (t) => t.title);
        const next: Task = { ...old, title: change.title?.trim() || old.title, ...clean(ctx, { ...old, ...change }), reminded: undefined };
        save(ctx, all(ctx).map((t) => (t.id === old.id ? next : t)));
        return next;
      },
    }),
    done: tool({ description: 'Marks a task as done. A repeating one comes back later.', input: z.object({ task: z.string().describe('Its id or title') }), run: (ctx, i) => done(ctx, i.task) }),
  },

  brief(ctx) {
    const due = sorted(all(ctx)).filter((t) => t.due && t.due <= ctx.today);
    return due.length ? `To do: ${due.map((t) => `${t.title}${t.due! < ctx.today ? ` (since ${formatDate(t.due!)})` : ''}${t.time ? ` at ${t.time}` : ''}`).join(', ')}` : undefined;
  },

  jobs: [
    {
      name: 'reminders',
      every: 1,
      async run(ctx) {
        const now = all(ctx).filter((t) => t.due && t.time && t.reminded !== t.due && `${t.due} ${t.time}` <= `${ctx.today} ${ctx.time}`);
        if (!now.length) return;
        save(ctx, all(ctx).map((t) => (now.some((n) => n.id === t.id) ? { ...t, reminded: t.due } : t)));
        await ctx.notify(`Reminder: ${now.map((t) => t.title).join(', ')}`);
      },
    },
  ],

  demo: (today) => ({
    store: {
      tasks: [
        { id: 'a1', title: 'Put the recycling out', due: today, repeat: 14 },
        { id: 'a2', title: 'Call the plumber back', due: today, time: '15:00' },
        { id: 'a3', title: 'Descale the kettle', due: addDays(today, 3), repeat: 60 },
        { id: 'a4', title: 'Find the bike pump' },
      ] satisfies Task[],
    },
  }),
});
