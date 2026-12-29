import { addDays, button, daysBetween, definePlugin, empty, field, find, form, formatDate, html, isDate, list, newId, relative, row, tool, z, type Context } from 'charlize';

interface Person {
  id: string;
  name: string;
  /** MM-DD, or YYYY-MM-DD when the year is known. */
  birthday?: string;
  /** Wants to be in touch this often, in days. */
  every?: number;
  talked?: string;
  notes: { on: string; text: string }[];
}

const all = (ctx: Context) => ctx.store.get<Person[]>('people', []);
const save = (ctx: Context, people: Person[]) => ctx.store.set('people', people);
const change = (ctx: Context, id: string, fn: (p: Person) => Person) => save(ctx, all(ctx).map((p) => (p.id === id ? fn(p) : p)));

/** 29 February moves to 1 March in other years. */
const inYear = (monthDay: string, year: number) => (isDate(`${year}-${monthDay}`) ? `${year}-${monthDay}` : `${year}-03-01`);
export function nextBirthday(birthday: string, today: string): string {
  const year = Number(today.slice(0, 4));
  const thisYear = inYear(birthday.slice(-5), year);
  return thisYear >= today ? thisYear : inYear(birthday.slice(-5), year + 1);
}
const turns = (birthday: string, on: string) => (birthday.length === 10 ? Number(on.slice(0, 4)) - Number(birthday.slice(0, 4)) : undefined);

function readBirthday(text: string | undefined) {
  const b = text?.trim();
  if (!b) return undefined;
  if (isDate(b) || (/^\d{2}-\d{2}$/.test(b) && isDate(`2024-${b}`))) return b;
  throw new Error('The birthday should look like 1990-05-01, or 05-01 without the year');
}

function add(ctx: Context, i: { name: string; birthday?: string; every?: number; note?: string }) {
  if (!i.name.trim()) throw new Error('Who is it?');
  const person: Person = { id: newId(), name: i.name.trim(), birthday: readBirthday(i.birthday), every: i.every || undefined, talked: i.every ? ctx.today : undefined, notes: i.note ? [{ on: ctx.today, text: i.note }] : [] };
  save(ctx, [...all(ctx), person]);
  return person;
}

const birthdays = (ctx: Context, within: number) =>
  all(ctx)
    .flatMap((p) => (p.birthday ? [{ p, on: nextBirthday(p.birthday, ctx.today) }] : []))
    .filter((b) => daysBetween(ctx.today, b.on) <= within)
    .sort((a, b) => a.on.localeCompare(b.on));
const quiet = (ctx: Context) => all(ctx).filter((p) => p.every && addDays(p.talked ?? ctx.today, p.every) <= ctx.today);

const cake = ({ p, on }: { p: Person; on: string }) => {
  const age = turns(p.birthday!, on);
  return age ? `turns ${age}` : 'birthday';
};

export default definePlugin({
  name: 'People',
  description: 'Birthdays, notes, and who you meant to call.',

  widget(ctx) {
    const soon = birthdays(ctx, 45).slice(0, 4);
    const call = quiet(ctx).slice(0, 3);
    if (!soon.length && !call.length) return html`${empty(all(ctx).length ? 'No birthdays soon, and nobody to call.' : 'Nobody here yet.')}<a href="/p/people">Add someone</a>`;
    return list([
      ...call.map((p) => row({ title: `Call ${p.name}`, sub: `last talked ${relative(p.talked!, ctx.today)}`, due: true, end: button('talked', 'Talked', { id: p.id }) })),
      ...soon.map((b) => row({ title: b.p.name, sub: `${cake(b)} ${relative(b.on, ctx.today)}`, end: html`<time>${formatDate(b.on)}</time>` })),
    ]);
  },

  page: (ctx) => html`
    ${form('add', [
      field('name', 'Name', { show: true, required: true }),
      field('birthday', 'Birthday', { show: true, placeholder: '1990-05-01 or 05-01' }),
      field('every', 'Keep in touch every … days', { show: true, type: 'number', step: '1' }),
    ], 'Add person')}
    ${[...all(ctx)].sort((a, b) => a.name.localeCompare(b.name)).map((p) => html`<section><h2>${p.name}</h2>
      <p>${[p.birthday && `Birthday ${formatDate(nextBirthday(p.birthday, ctx.today))}`, p.every && `every ${p.every} days`, p.talked && `last talked ${relative(p.talked, ctx.today)}`].filter(Boolean).join(', ')}</p>
      ${p.notes.length > 0 && list(p.notes.map((n) => row({ title: n.text, sub: formatDate(n.on) })))}
      ${form('note', field('text', `Note about ${p.name}`, { placeholder: 'Add a note', required: true }), 'Add', { id: p.id })}
      <div class="buttons">${button('talked', 'Talked today', { id: p.id })}${button('remove', 'Remove', { id: p.id }, { quiet: true, confirm: `Remove ${p.name} and their notes?` })}</div></section>`)}`,

  actions: {
    add: (ctx, i) => void add(ctx, { name: i.name ?? '', birthday: i.birthday, every: Number(i.every) || undefined }),
    talked: (ctx, i) => change(ctx, i.id ?? '', (p) => ({ ...p, talked: ctx.today })),
    note: (ctx, i) => change(ctx, i.id ?? '', (p) => ({ ...p, notes: [{ on: ctx.today, text: (i.text ?? '').trim() }, ...p.notes] })),
    remove: (ctx, i) => save(ctx, all(ctx).filter((p) => p.id !== i.id)),
  },

  tools: {
    list: tool({ description: 'Everyone, with birthdays, notes and when the user last talked to them.', input: z.object({}), run: all }),
    add: tool({ description: 'Adds a person.', input: z.object({ name: z.string(), birthday: z.string().optional().describe('YYYY-MM-DD, or MM-DD without the year'), every: z.number().int().optional().describe('Keep in touch every so many days'), note: z.string().optional() }), run: add }),
    update: tool({
      description: 'Adds a note about a person, records that the user talked to them, or changes their details.',
      input: z.object({ person: z.string(), note: z.string().optional(), talked: z.boolean().optional(), birthday: z.string().optional(), every: z.number().int().optional() }),
      run(ctx, i) {
        const { id } = find(all(ctx), i.person, (p) => p.name);
        const birthday = readBirthday(i.birthday);
        change(ctx, id, (p) => ({ ...p, birthday: birthday ?? p.birthday, every: i.every ?? p.every, talked: i.talked ? ctx.today : (p.talked ?? (i.every ? ctx.today : undefined)), notes: i.note ? [{ on: ctx.today, text: i.note }, ...p.notes] : p.notes }));
        return all(ctx).find((p) => p.id === id);
      },
    }),
  },

  brief(ctx) {
    const lines = [
      ...birthdays(ctx, 7).map((b) => `${b.p.name} ${cake(b)} ${relative(b.on, ctx.today)}`),
      ...quiet(ctx).map((p) => `Call ${p.name}, last talked ${relative(p.talked!, ctx.today)}`),
    ];
    return lines.length ? lines.join('. ') : undefined;
  },

  demo: (today) => ({
    store: {
      people: [
        { id: 'm1', name: 'Grandma Jo', every: 14, talked: addDays(today, -19), notes: [{ on: addDays(today, -19), text: 'New hip is doing well' }] },
        { id: 'm2', name: 'Ravi', birthday: `1991-${addDays(today, 4).slice(5)}`, notes: [] },
        { id: 'm3', name: 'Lena', birthday: addDays(today, 17).slice(5), notes: [] },
      ] satisfies Person[],
    },
  }),
});
