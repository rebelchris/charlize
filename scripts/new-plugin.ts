import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const id = process.argv[2] ?? '';
if (!/^[a-z][a-z0-9-]{0,29}$/.test(id)) {
  console.error('Give it a name in lowercase letters, digits and dashes: npm run new-plugin coffee-count');
  process.exit(1);
}
const dir = join(resolve(process.env.DATA_DIR ?? fileURLToPath(new URL('../data', import.meta.url))), 'plugins', id);
if (existsSync(dir) || existsSync(fileURLToPath(new URL(`../plugins/${id}`, import.meta.url)))) {
  console.error(`There is already a plugin called ${id}.`);
  process.exit(1);
}
const name = id.replaceAll('-', ' ').replace(/^./, (c) => c.toUpperCase());
mkdirSync(dir, { recursive: true });
writeFileSync(
  join(dir, 'plugin.ts'),
  `import { button, definePlugin, figure, html, tool, z, type Context } from 'charlize';

const count = (ctx: Context) => ctx.store.get<Record<string, number>>('days', {})[ctx.today] ?? 0;
const add = (ctx: Context) => ctx.store.set('days', { ...ctx.store.get('days', {}), [ctx.today]: count(ctx) + 1 });

export default definePlugin({
  name: '${name}',
  description: 'Counts something every day.',

  // The card on the home page.
  widget: (ctx) => html\`\${figure(count(ctx), 'today')}\${button('add', 'Add one')}\`,

  // What its buttons and forms do.
  actions: { add },

  // What Charlize can do with it in chat.
  tools: {
    add: tool({ description: 'Adds one to today for ${name}.', input: z.object({}), run: (ctx) => { add(ctx); return \`\${count(ctx)} today\`; } }),
  },
});
`,
);
console.log(`Made ${join(dir, 'plugin.ts')}\nRestart Charlize, then turn on “${name}” in Settings.`);
