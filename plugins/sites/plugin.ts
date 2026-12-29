import { button, definePlugin, empty, html, list, row, tool, z, type Context } from 'charlize';

interface Status {
  /** Newest last: how long it took in ms, or null when it was down. */
  checks: (number | null)[];
  problem?: string;
  /** The user was told it is down. */
  told?: boolean;
}

const KEEP = 24;
const urls = (ctx: Context) => [...new Set((ctx.settings.urls ?? '').split('\n').map((s) => s.trim()).filter((s) => URL.canParse(s) && /^https?:/.test(s)))];
const statuses = (ctx: Context) => ctx.store.get<Record<string, Status>>('sites', {});
const name = (url: string) => new URL(url).host.replace(/^www\./, '') + new URL(url).pathname.replace(/\/$/, '');

async function check(ctx: Context) {
  const old = statuses(ctx);
  const news: string[] = [];
  const entries = await Promise.all(
    urls(ctx).map(async (url): Promise<[string, Status]> => {
      const start = performance.now();
      let problem: string | undefined;
      try {
        const res = await ctx.fetch(url, { headers: { 'User-Agent': 'charlize-uptime' } });
        await res.body?.cancel();
        if (!res.ok) problem = `answered ${res.status}`;
      } catch (err) {
        problem = (err as Error).name === 'TimeoutError' ? 'took too long' : 'can’t be reached';
      }
      const before = old[url] ?? { checks: [] };
      const now: Status = { checks: [...before.checks, problem ? null : Math.round(performance.now() - start)].slice(-KEEP), problem, told: before.told };
      // Two in a row, so one hiccup doesn't send a message.
      if (problem && !now.told && now.checks.length > 1 && now.checks.at(-2) === null) {
        now.told = true;
        news.push(`${name(url)} is down: it ${problem}.`);
      } else if (!problem && now.told) {
        now.told = undefined;
        news.push(`${name(url)} is back up.`);
      }
      return [url, now];
    }),
  );
  ctx.store.set('sites', Object.fromEntries(entries));
  if (news.length) await ctx.notify(news.join('\n'));
}

export default definePlugin({
  name: 'Sites',
  description: 'Checks your websites every five minutes and tells you when one is down.',
  settings: { urls: { label: 'Addresses, one per line', lines: true, placeholder: 'https://example.com' } },

  widget(ctx) {
    const sites = statuses(ctx);
    if (!urls(ctx).length) return html`${empty('No sites to watch.')}<a href="/settings">Add an address</a>`;
    return html`${list(urls(ctx).map((url) => {
      const s = sites[url], last = s?.checks.at(-1);
      return row({
        title: name(url), href: url, due: !!s?.problem,
        sub: html`<span class="pulse">${(s?.checks ?? []).map((ms) => html`<i class="${ms === null ? 'down' : ''}"></i>`)}</span>`,
        end: html`<span>${!s ? 'not checked yet' : (s.problem ?? `${last} ms`)}</span>`,
      });
    }))}${button('check', 'Check now', {}, { quiet: true })}`;
  },

  actions: { check },
  tools: { status: tool({ description: "Whether the user's websites are up, from the last checks.", input: z.object({}), run: statuses }) },
  brief(ctx) {
    const down = Object.entries(statuses(ctx)).filter(([, s]) => s.problem);
    return down.length ? `Down: ${down.map(([url, s]) => `${name(url)} (${s.problem})`).join(', ')}` : undefined;
  },
  jobs: [{ name: 'check', every: 5, run: check }],

  demo: () => ({
    settings: { urls: 'https://blog.example.com\nhttps://shop.example.com' },
    store: { sites: { 'https://blog.example.com': { checks: Array.from({ length: KEEP }, (_, i) => 120 + ((i * 37) % 60)) }, 'https://shop.example.com': { checks: Array.from({ length: KEEP }, (_, i) => (i === 9 || i === 10 ? null : 240 + ((i * 53) % 90))) } } satisfies Record<string, Status> },
  }),
});
