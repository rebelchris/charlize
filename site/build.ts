/** The website. Its widgets are the real ones, rendered from the plugins with their demo data. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/app.ts';
import { openConfig } from '../src/config.ts';
import { html, raw } from '../src/html.ts';
import { card } from '../src/pages.ts';
import { loadPlugins } from '../src/plugins.ts';

const REPO = 'https://github.com/rebelchris/charlize';
/** Where the site will live, like https://charlize.example.com/. Link previews need the full address. */
const SITE_URL = process.env.SITE_URL;
const root = fileURLToPath(new URL('..', import.meta.url));
const at = (path: string) => join(root, path);
const read = (path: string) => readFileSync(at(path), 'utf8');

const loaded = await loadPlugins([{ path: at('plugins'), own: false }, { path: at('examples'), own: false }]);
if (loaded.broken.length) throw new Error(JSON.stringify(loaded.broken));
const dataDir = mkdtempSync(join(tmpdir(), 'charlize-site-'));
const config = openConfig(dataDir);
config.save({ timeZone: 'Europe/Amsterdam', place: { name: 'Utrecht, Netherlands', lat: 52.09, lon: 5.12 } });
const app = createApp({ config, loaded, dataDir, demo: true });
rmSync(dataDir, { recursive: true });

const on = ['garden', 'meters', 'tasks', 'people', 'weather', 'home-assistant'];
const order = [...on, 'notes', 'sites'];
const one = async (id: string) => {
  const text = (await card(app, loaded.plugins.get(id)!)).text;
  // Shown, not used: links and forms have nowhere to go here.
  return raw(text.replace('<section ', `<section inert ${order.includes(id) && !on.includes(id) ? 'hidden ' : ''}`));
};
const cards = await Promise.all(order.map(one));

const page = html`<html lang="en" data-colour="cobalt" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Charlize, a home page for your household</title>
<meta name="description" content="A self-hosted home page for your household, with an assistant that can use every widget on it. Pick the widgets you want, or write your own in one file.">
<meta property="og:title" content="A home page for your actual home">${SITE_URL && html`<meta property="og:image" content="${new URL('og.png', SITE_URL).href}"><meta name="twitter:card" content="summary_large_image">`}
<link rel="icon" href="icon.svg"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="site.css"><script src="site.js" defer></script></head><body>
<nav class="top"><span class="mark">Charlize</span><a href="${REPO}">GitHub</a></nav>
<header class="band hero">
  <div class="intro"><h1>A home page for your actual home.</h1>
  <div><p>What needs watering, who has a birthday, how long the power will last. Charlize runs on a computer in your house, and you can talk to it.</p>
  <a class="go" href="#start">Set it up</a></div></div>
  <div class="switches" role="group" aria-label="Choose widgets">${order.map((id) => html`<button aria-pressed="${String(on.includes(id))}" aria-controls="w-${id}">${loaded.plugins.get(id)!.plugin.name}</button>`)}</div>
  <div class="wall">${cards}</div>
  <p class="sample">These are the real widgets, filled with made-up data.</p>
</header>
<section class="band talk"><div class="two">
  <div class="say"><h2>Tell it what you did.</h2>
    <p>Every widget teaches Charlize what it can do, so you can type instead of tapping through screens. Chat in the app or on Telegram.</p>
    <p>At seven it sends one message with what matters that day.</p></div>
  <div class="plate chat" role="img" aria-label="An example conversation"><ol>
    <li class="charlize">Water the monstera and the tomatoes. Recycling goes out today, and the plumber wants a call at 15:00.</li>
    <li class="you">did both plants. meter says 74</li>
    <li class="charlize">Watered the monstera and the tomatoes. At 74 kWh you have about six days of power left.</li>
    <li class="you">remind me to top up on friday at 9</li>
    <li class="charlize">I’ll remind you on Friday at 09:00.</li></ol></div>
</div></section>
<section class="band write"><div class="two">
  <div class="say"><h2>A widget is one file.</h2>
    <p>This is a whole plugin: the card, its setting, a tool for the assistant and a reminder the evening before. Save it in <code>data/plugins/bin-day</code>, restart, and turn it on.</p>
    ${await one('bin-day')}
    <a href="${REPO}/blob/main/docs/plugins.md">How to write a plugin</a></div>
  <pre tabindex="0"><code>${read('examples/bin-day/plugin.ts').trim()}</code></pre>
</div></section>
<section class="band start" id="start"><h2>Set it up</h2>
  <pre tabindex="0" style="margin-top:28px"><code>git clone ${REPO}
cd charlize
npm install
npm start</code></pre>
  <div class="more"><p>You need Node 22.18 or newer. Open the link it prints, say where you live and pick your widgets.</p>
    <p>Chat needs your own Anthropic API key, which costs money per message. Everything else works without one.</p>
    <p>What you save is kept as plain files in one folder on your computer. When you chat, the messages and what the widgets look up for them go to Anthropic. A few widgets fetch things themselves: the weather comes from Open-Meteo.</p></div>
</section>
<footer><a href="${REPO}">GitHub</a><a href="${REPO}/blob/main/LICENSE">MIT licence</a></footer>
</body></html>`;

mkdirSync(at('dist'), { recursive: true });
writeFileSync(at('dist/index.html'), `<!doctype html>${page}`);
cpSync(at('public'), at('dist'), { recursive: true });
for (const f of ['site.css', 'site.js', 'og.png']) cpSync(at(`site/${f}`), at(`dist/${f}`), { force: true });
rmSync(at('dist/app.js'));
console.log('Built dist/');
