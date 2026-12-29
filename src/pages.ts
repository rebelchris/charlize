import { messages, type App } from './app.ts';
import { apiKey } from './assistant.ts';
import { COLOURS, MODELS, THEMES } from './config.ts';
import { formatDate, localTime } from './dates.ts';
import { html, raw, type Html, type Part } from './html.ts';
import type { Loaded } from './plugins.ts';
import type { Telegram } from './telegram.ts';
import { field } from './ui.ts';

/** Forms made with the building blocks name their action as "do:name". */
const own = (id: string, body: Html) => raw(body.text.replaceAll('action="do:', `action="/do/${id}/`));

export function layout(app: App, o: { title: string; body: Part; path: string; nav?: boolean }): string {
  const { colour, theme } = app.config.value;
  const link = (href: string, label: string) => html`<a href="${href}" ${o.path === href && html`aria-current="page"`}>${label}</a>`;
  return `<!doctype html>${html`<html lang="en" data-colour="${colour}" data-theme="${theme}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${o.title}</title><link rel="stylesheet" href="/style.css"><link rel="icon" href="/icon.svg"><link rel="apple-touch-icon" href="/icon.png">
<link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Charlize"><script src="/app.js" defer></script></head>
<body>${o.nav !== false && html`<nav><a class="mark" href="/">Charlize</a>${link('/', 'Home')}${link('/chat', 'Chat')}${link('/settings', 'Settings')}</nav>`}
<main>${o.body}</main><p id="toast" role="status"></p></body></html>`}`;
}

const timeout = <T>(work: Promise<T>, ms: number) =>
  Promise.race([work, new Promise<never>((_, no) => setTimeout(() => no(new Error('it took too long')), ms).unref())]);

/** One widget. If it breaks, the card says so and the rest of the page still works. */
export async function card(app: App, { id, plugin }: Loaded, wide = false): Promise<Html> {
  let body: Html;
  try {
    body = own(id, await timeout(Promise.resolve(plugin.widget!(app.context(id))), 12_000));
  } catch (err) {
    app.log(`widget ${id}: ${(err as Error).message}`);
    body = html`<p class="empty">Couldn’t load this: ${(err as Error).message}.</p>`;
  }
  return html`<section class="plate${wide ? ' wide' : ''}" id="w-${id}"><h2>${plugin.page ? html`<a href="/p/${id}">${plugin.name}</a>` : plugin.name}</h2>${body}</section>`;
}

export async function home(app: App): Promise<Html> {
  const wide = new Map(app.config.value.widgets.map((w) => [w.id, w.wide]));
  const cards = await Promise.all(app.enabled().filter((l) => l.plugin.widget).map((l) => card(app, l, wide.get(l.id))));
  const today = app.context('').today;
  return html`<h1>${formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
    ${cards.length ? html`<div class="wall">${cards}</div>` : html`<div class="plate"><p class="empty">Your home page is empty.</p><a href="/settings">Choose widgets</a></div>`}`;
}

export async function page(app: App, { id, plugin }: Loaded): Promise<Html> {
  return html`<h1>${plugin.name}</h1><div class="plate page">${own(id, await plugin.page!(app.context(id)))}</div>`;
}

export function chat(app: App): Html {
  const { timeZone } = app.config.value;
  const all = messages(app.core).slice(-60);
  return html`<h1>Chat</h1><div class="plate chat" id="chat">
    ${all.length ? html`<ol>${all.map((m) => html`<li class="${m.from}" title="${localTime(new Date(m.at), timeZone)}">${m.text}</li>`)}</ol>` : html`<p class="empty">${apiKey(app) || app.demo ? 'Ask what needs doing today, or tell Charlize what you just did.' : html`Chat needs an Anthropic API key. <a href="/settings#assistant">Add one in Settings</a>.`}</p>`}
    <form class="fields" method="post" action="/chat">${field('text', 'Message', { placeholder: 'Watered the basil', required: true })}<button>Send</button></form></div>`;
}

const places = (app: App) => field('place', 'Town', { show: true, value: app.config.value.place?.name, placeholder: 'For the weather' });
const zones = (app: App) => field('timeZone', 'Time zone', { show: true, value: app.config.value.timeZone, options: [...new Set([app.config.value.timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((z) => [z, z.replaceAll('_', ' ')] as const) });
const choices = (o: Record<string, string>) => Object.entries(o);

export const setup = (app: App) => html`<h1>Hi, I’m Charlize.</h1>
  <form class="plate page setup" method="post" action="/setup" data-zone>
    <fieldset><legend>You</legend>${field('name', 'Your name', { show: true })}${places(app)}${zones(app)}</fieldset>
    <fieldset class="pick"><legend>What goes on your home page?</legend>
      ${[...app.loaded.plugins.values()].map(({ id, plugin }) => html`<label><input type="checkbox" name="on" value="${id}" ${['tasks', 'weather', 'notes'].includes(id) && html`checked`}><span><b>${plugin.name}</b> ${plugin.description}</span></label>`)}
    </fieldset><button>Make my home page</button></form>`;

export function settings(app: App, telegram: Telegram): Html {
  const c = app.config.value;
  const on = app.enabled();
  const off = [...app.loaded.plugins.values()].filter((l) => !on.includes(l));
  const wide = new Map(c.widgets.map((w) => [w.id, w.wide]));
  const move = (id: string, what: string, label: Part, name: string, disabled = false) =>
    html`<form method="post" action="/settings/widget"><input type="hidden" name="id" value="${id}"><button class="quiet" name="do" value="${what}" aria-label="${name}" ${disabled && html`disabled`}>${label}</button></form>`;
  const save = (what: string, fields: Part) => html`<form class="fields" method="post" action="/settings/${what}">${fields}<button>Save</button></form>`;

  return html`<h1>Settings</h1><div class="wall settings">
    <section class="plate wide"><h2>Widgets</h2>
      <ul class="list">${on.map(({ id, plugin }, i) => html`<li class="row"><div class="what"><span>${plugin.name}</span></div>
        ${move(id, 'up', '↑', `Move ${plugin.name} up`, i === 0)}${move(id, 'down', '↓', `Move ${plugin.name} down`, i === on.length - 1)}${move(id, 'wide', wide.get(id) ? 'Wide' : 'Normal', `Change the width of ${plugin.name}`)}${move(id, 'off', 'Turn off', `Turn ${plugin.name} off`)}</li>`)}</ul>
      ${off.length > 0 && html`<h3>Off</h3><ul class="list">${off.map(({ id, plugin }) => html`<li class="row"><div class="what"><span>${plugin.name}</span><small>${plugin.description}</small></div>${move(id, 'on', 'Turn on', `Turn ${plugin.name} on`)}</li>`)}</ul>`}
      ${app.loaded.broken.map((b) => html`<p class="empty">The plugin “${b.id}” couldn’t be loaded: ${b.error}</p>`)}</section>
    ${on.filter((l) => l.plugin.settings).map(({ id, plugin }) => html`<section class="plate" id="s-${id}"><h2>${plugin.name}</h2>${save(`plugin/${id}`, Object.entries(plugin.settings!).map(([key, s]) => {
      const value = app.context(id).settings[key];
      return field(key, s.label, { show: true, options: s.options, rows: s.lines ? 4 : undefined, type: s.secret ? 'password' : 'text', value: s.secret ? '' : value, placeholder: s.secret && value ? 'Saved. Type to replace it' : s.placeholder });
    }))}</section>`)}
    <section class="plate"><h2>You</h2>${save('you', [field('name', 'Your name', { show: true, value: c.name }), places(app), zones(app)])}</section>
    <section class="plate"><h2>Look</h2>${save('look', [field('colour', 'Colour', { show: true, value: c.colour, options: choices(COLOURS) }), field('theme', 'Theme', { show: true, value: c.theme, options: choices(THEMES) })])}</section>
    <section class="plate" id="assistant"><h2>Assistant</h2>${save('assistant', [
      field('anthropicKey', 'Anthropic API key', { show: true, type: 'password', placeholder: apiKey(app) ? 'Saved. Type to replace it' : 'sk-ant-…' }),
      field('model', 'Model', { show: true, value: c.model, options: choices(MODELS) }),
      field('brief', 'Morning brief at (empty is off)', { show: true, type: 'time', value: c.brief }),
    ])}</section>
    <section class="plate" id="telegram"><h2>Telegram</h2>
      ${telegram.error && html`<p class="empty">Couldn’t connect: ${telegram.error}</p>`}
      ${telegram.username && (c.telegramChat ? html`<p>Connected to @${telegram.username}.</p>` : html`<p><a href="https://t.me/${telegram.username}?start=${c.pairing}" target="_blank" rel="noopener">Open @${telegram.username} and press Start</a> to connect your chat.</p>`)}
      ${save('telegram', field('telegramToken', 'Bot token from @BotFather', { show: true, type: 'password', placeholder: c.telegramToken ? 'Saved. Type to replace it' : '' }))}
      ${c.telegramToken && html`<form method="post" action="/settings/telegram" data-confirm="Disconnect Telegram?"><button class="quiet" name="forget" value="yes">Disconnect</button></form>`}</section>
  </div>`;
}

export const signIn = html`<h1>Charlize</h1><div class="plate"><p>Open the link that Charlize printed when it started. It looks like <code>http://…/?k=…</code></p></div>`;
