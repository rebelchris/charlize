import { button, definePlugin, empty, field, find, form, html, newId, tick, tool, z, type Context, type Part } from 'charlize';

interface Note {
  id: string;
  title: string;
  /** Plain text. A line starting with [ ] or [x] is a tick box; a line with a web address becomes a link. */
  text: string;
}

const all = (ctx: Context) => ctx.store.get<Note[]>('notes', []);
const save = (ctx: Context, notes: Note[]) => ctx.store.set('notes', notes);
const BOX = /^\s*(?:[-*]\s*)?\[( |x|X)\]\s*(.*)$/;
const LINK = /^(.*?):?\s*(https?:\/\/\S+)\s*$/;

function show(note: Note): Part {
  return note.text.split('\n').map((line, i) => {
    const box = BOX.exec(line);
    if (box) return html`<li class="row${box[1] === ' ' ? '' : ' done'}">${tick('tick', box[2] ?? '', { id: note.id, line: i }, box[1] !== ' ')}<div class="what"><span>${box[2]}</span></div></li>`;
    const link = LINK.exec(line);
    if (link) return html`<li><a href="${link[2]}" target="_blank" rel="noopener">${link[1]?.trim() || new URL(link[2]!).host}</a></li>`;
    return line.trim() && html`<li>${line}</li>`;
  });
}

function put(ctx: Context, i: { id?: string; title: string; text: string }) {
  const note: Note = { id: i.id || newId(), title: i.title.trim() || 'Note', text: i.text.replace(/\r/g, '').trimEnd() };
  const notes = all(ctx);
  save(ctx, notes.some((n) => n.id === note.id) ? notes.map((n) => (n.id === note.id ? note : n)) : [...notes, note]);
  return note;
}

const HELP = '[ ] a tick box\nA link: https://example.com';

export default definePlugin({
  name: 'Notes',
  description: 'Lists, links and things to remember. Charlize can write them for you.',

  widget: (ctx) =>
    all(ctx).length
      ? html`${all(ctx).map((n) => html`<h3>${n.title}</h3><ul class="list">${show(n)}</ul>`)}`
      : html`${empty('No notes yet.')}<a href="/p/notes">Write one</a>`,

  page: (ctx) => html`
    ${form('save', [field('title', 'Title', { show: true, required: true }), field('text', 'Note', { show: true, rows: 4, placeholder: HELP })], 'Add note')}
    ${all(ctx).map((n) => html`<section><h2>${n.title}</h2><ul class="list">${show(n)}</ul>
      <details><summary>Edit</summary>${form('save', [field('title', 'Title', { show: true, value: n.title }), field('text', 'Note', { show: true, rows: 8, value: n.text })], 'Save', { id: n.id })}
      ${button('remove', 'Delete', { id: n.id }, { quiet: true, confirm: `Delete “${n.title}”?` })}</details></section>`)}`,

  actions: {
    save: (ctx, i) => void put(ctx, { id: i.id, title: i.title ?? '', text: i.text ?? '' }),
    tick(ctx, i) {
      const note = find(all(ctx), i.id, (n) => n.title);
      const lines = note.text.split('\n');
      const at = Number(i.line);
      lines[at] = (lines[at] ?? '').replace(/\[( |x|X)\]/, (box) => (box === '[ ]' ? '[x]' : '[ ]'));
      put(ctx, { ...note, text: lines.join('\n') });
    },
    remove: (ctx, i) => save(ctx, all(ctx).filter((n) => n.id !== i.id)),
  },

  tools: {
    list: tool({ description: 'All notes and lists on the home page.', input: z.object({}), run: all }),
    save: tool({
      description: 'Writes a note, checklist or list of links on the home page. With an id it replaces that note, so send the whole text. Lines starting with "[ ] " are tick boxes; "Label: https://…" is a link.',
      input: z.object({ id: z.string().optional(), title: z.string(), text: z.string() }),
      run(ctx, i) {
        if (i.id) find(all(ctx), i.id, (n) => n.title);
        return put(ctx, i);
      },
    }),
    remove: tool({
      description: 'Deletes a note. Only when the user asks.',
      input: z.object({ note: z.string() }),
      run(ctx, i) {
        const note = find(all(ctx), i.note, (n) => n.title);
        save(ctx, all(ctx).filter((n) => n.id !== note.id));
        return `Deleted ${note.title}`;
      },
    }),
  },

  demo: () => ({ store: { notes: [{ id: 'n1', title: 'Weekend away', text: '[x] Book the ferry\n[ ] Ask next door to feed the cat\n[ ] Charge the camera' }] satisfies Note[] } }),
});
