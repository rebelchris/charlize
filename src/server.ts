import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { App } from './app.ts';
import { ask } from './assistant.ts';
import { COLOURS, MODELS, THEMES, type Config, type WidgetChoice } from './config.ts';
import { html, type Part } from './html.ts';
import * as pages from './pages.ts';
import type { Place } from './plugin.ts';
import type { Telegram } from './telegram.ts';

const FILES: Record<string, string> = {
  'style.css': 'text/css; charset=utf-8',
  'app.js': 'text/javascript; charset=utf-8',
  'icon.svg': 'image/svg+xml',
  'icon.png': 'image/png',
  'familjen-grotesk-latin-wght-normal.woff2': 'font/woff2',
};
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  // Not no-referrer: browsers then send `Origin: null` with plain forms, which looks like another site.
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'no-store',
};

/** Something the user can fix; shown to them as it is. */
class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
const cookie = (req: IncomingMessage) => /(?:^|;\s*)charlize=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';

async function body(req: IncomingMessage): Promise<URLSearchParams> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > 200_000) throw new Refused(413, 'That is too much text');
    parts.push(part);
  }
  return new URLSearchParams(Buffer.concat(parts).toString('utf8'));
}

async function findPlace(name: string): Promise<Place> {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(name.split(',')[0]!)}`, { signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
  if (!res?.ok) throw new Refused(502, 'Couldn’t look up that town. Try again, or leave it empty for now.');
  const hit = ((await res.json()) as { results?: { name: string; country?: string; latitude: number; longitude: number }[] }).results?.[0];
  if (!hit) throw new Refused(400, `Couldn’t find a town called ${name}`);
  return { name: [hit.name, hit.country].filter(Boolean).join(', '), lat: hit.latitude, lon: hit.longitude };
}

const pick = <T extends string>(value: string | null, from: Record<T, string>, fallback: T) => (value !== null && Object.hasOwn(from, value) ? (value as T) : fallback);

export function createHttp(app: App, telegram: Telegram) {
  const { config } = app;

  async function you(form: URLSearchParams): Promise<Partial<Config>> {
    const place = (form.get('place') ?? '').trim();
    const timeZone = form.get('timeZone') ?? '';
    return {
      name: (form.get('name') ?? '').trim().slice(0, 40),
      timeZone: timeZone === 'UTC' || Intl.supportedValuesOf('timeZone').includes(timeZone) ? timeZone : config.value.timeZone,
      place: !place ? undefined : place === config.value.place?.name ? config.value.place : await findPlace(place),
    };
  }

  /** Every change comes through here. Returns the page to go to. */
  async function post(path: string, form: URLSearchParams): Promise<string> {
    const c = config.value;
    const parts = path.split('/').slice(1).map(decodeURIComponent);
    const known = (id = '') => app.loaded.plugins.get(id);

    if (path === '/setup') {
      const on = form.getAll('on').filter(known);
      config.save({ ...(await you(form)), widgets: on.map((id) => ({ id })), ready: true });
      return '/';
    }
    if (path === '/chat') {
      const text = (form.get('text') ?? '').trim();
      if (!text) throw new Refused(400, 'Type a message first');
      await ask(app, text);
      return '/chat';
    }
    if (parts[0] === 'do' && parts.length === 3) {
      const loaded = app.enabled().find((l) => l.id === parts[1]);
      const actions = loaded?.plugin.actions ?? {};
      if (!Object.hasOwn(actions, parts[2]!)) throw new Refused(404, 'That button doesn’t do anything any more');
      try {
        await actions[parts[2]!]!(app.context(loaded!.id), Object.fromEntries(form));
      } catch (err) {
        throw new Refused(400, (err as Error).message);
      }
      return '';
    }
    switch (path) {
      case '/settings/widget': {
        const id = form.get('id') ?? '';
        if (!known(id)) throw new Refused(404, 'There is no such widget');
        const list: WidgetChoice[] = c.widgets.filter((w) => known(w.id));
        const at = list.findIndex((w) => w.id === id);
        const what = form.get('do');
        if (what === 'on' && at < 0) list.push({ id });
        else if (at >= 0 && what === 'off') list.splice(at, 1);
        else if (at >= 0 && what === 'wide') list[at] = { id, wide: !list[at]!.wide };
        else if (at >= 0 && (what === 'up' || what === 'down')) {
          const to = at + (what === 'up' ? -1 : 1);
          if (list[to]) [list[at], list[to]] = [list[to]!, list[at]!];
        }
        config.save({ widgets: list });
        return '/settings';
      }
      case '/settings/you':
        config.save(await you(form));
        return '/settings';
      case '/settings/look':
        config.save({ colour: pick(form.get('colour'), COLOURS, c.colour), theme: pick(form.get('theme'), THEMES, c.theme) });
        return '/settings';
      case '/settings/assistant': {
        const brief = form.get('brief') ?? '';
        config.save({ model: pick(form.get('model'), MODELS, c.model), brief: /^\d{2}:\d{2}$/.test(brief) ? brief : '', anthropicKey: form.get('anthropicKey')?.trim() || c.anthropicKey });
        return '/settings';
      }
      case '/settings/telegram': {
        const token = form.get('forget') ? '' : form.get('telegramToken')?.trim() || c.telegramToken;
        if (token !== c.telegramToken) config.save({ telegramToken: token, telegramChat: undefined });
        await telegram.restart();
        return '/settings';
      }
    }
    if (parts[0] === 'settings' && parts[1] === 'plugin' && known(parts[2])) {
      const id = parts[2]!, old = c.plugins[id] ?? {};
      const next = Object.entries(known(id)!.plugin.settings ?? {}).map(([key, s]) => {
        const value = (form.get(key) ?? '').replace(/\r/g, '').trim();
        return [key, s.secret && !value ? (old[key] ?? '') : value];
      });
      config.save({ plugins: { ...c.plugins, [id]: Object.fromEntries(next) } });
      return '/settings';
    }
    throw new Refused(404, 'There is nothing here');
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://charlize');
    const path = url.pathname;
    const send = (status: number, type: string, data: string | Buffer, extra: Record<string, string> = {}) => {
      res.writeHead(status, { ...HEADERS, 'Content-Type': type, ...extra });
      res.end(req.method === 'HEAD' ? undefined : data);
    };
    const show = (status: number, title: string, content: Part, nav = true) => send(status, 'text/html; charset=utf-8', pages.layout(app, { title, body: content, path, nav }));

    const file = path.slice(1);
    if (Object.hasOwn(FILES, file)) return send(200, FILES[file]!, readFileSync(new URL(`../public/${file}`, import.meta.url)), { 'Cache-Control': 'max-age=3600' });

    const key = config.value.key;
    if (req.method === 'GET' && same(url.searchParams.get('k') ?? '', key)) {
      const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
      return send(303, 'text/plain', '', { Location: '/', 'Set-Cookie': `charlize=${key}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}` });
    }
    if (!app.demo && !same(cookie(req), key)) return show(401, 'Charlize', pages.signIn, false);

    if (req.method === 'POST') {
      // Forms on other sites can't press buttons here.
      const origin = req.headers.origin;
      if (origin && (origin === 'null' || new URL(origin).host !== req.headers.host)) throw new Refused(403, 'That came from another site');
      const to = await post(path, await body(req));
      if (req.headers.accept === 'application/json') return send(200, 'application/json', JSON.stringify({ to }));
      const back = URL.canParse(req.headers.referer ?? '') ? new URL(req.headers.referer!).pathname : '/';
      return send(303, 'text/plain', '', { Location: to || back });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new Refused(405, 'That isn’t possible');

    if (path === '/manifest.webmanifest') {
      // An app on an iPhone's home screen has its own cookies, so it signs in with the link.
      return send(200, 'application/manifest+json', JSON.stringify({ name: 'Charlize', short_name: 'Charlize', display: 'standalone', start_url: app.demo ? '/' : `/?k=${key}`, background_color: '#1238a8', theme_color: '#1238a8', icons: [{ src: '/icon.png', sizes: '512x512', type: 'image/png' }] }));
    }
    if (!config.value.ready) return path === '/' ? show(200, 'Set up Charlize', pages.setup(app), false) : send(303, 'text/plain', '', { Location: '/' });
    if (path === '/') return show(200, 'Charlize', await pages.home(app));
    if (path === '/chat') return show(200, 'Chat', pages.chat(app));
    if (path === '/settings') return show(200, 'Settings', pages.settings(app, telegram));
    const loaded = path.startsWith('/p/') ? app.enabled().find((l) => l.id === path.slice(3)) : undefined;
    if (loaded?.plugin.page) return show(200, loaded.plugin.name, await pages.page(app, loaded));
    throw new Refused(404, 'There is nothing here');
  }

  return createServer((req, res) => {
    handle(req, res).catch((err: Error) => {
      const status = err instanceof Refused ? err.status : 500;
      if (status === 500) app.log(`${req.method} ${req.url?.split('?')[0]}: ${err.stack}`);
      const message = status === 500 ? 'Something went wrong. The log has the details.' : err.message;
      if (res.headersSent) return res.end();
      const json = req.headers.accept === 'application/json';
      res.writeHead(status, { ...HEADERS, 'Content-Type': json ? 'application/json' : 'text/html; charset=utf-8' });
      res.end(json ? JSON.stringify({ error: message }) : pages.layout(app, { title: 'Charlize', path: '', body: html`<div class="plate"><p>${message}</p><a href="/">Back to home</a></div>` }));
    });
  });
}
