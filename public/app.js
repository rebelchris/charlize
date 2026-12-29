// Everything works as plain forms and links. This only saves you the page reload.
const main = document.querySelector('main');
const toast = document.getElementById('toast');
let hide;
const say = (text) => {
  toast.textContent = text;
  toast.classList.add('on');
  clearTimeout(hide);
  hide = setTimeout(() => toast.classList.remove('on'), 4000);
};

const zone = document.querySelector('[data-zone] [name=timeZone]');
if (zone) zone.value = Intl.DateTimeFormat().resolvedOptions().timeZone || zone.value;

const toEnd = () => document.querySelector('.chat li:last-child')?.scrollIntoView({ block: 'end' });
toEnd();

async function refresh() {
  const res = await fetch(location.href, { headers: { Accept: 'text/html' } });
  if (!res.ok) return location.reload();
  const page = new DOMParser().parseFromString(await res.text(), 'text/html');
  const open = [...main.querySelectorAll('details')].map((d) => d.open);
  main.replaceChildren(...page.querySelector('main').childNodes);
  document.documentElement.dataset.colour = page.documentElement.dataset.colour;
  document.documentElement.dataset.theme = page.documentElement.dataset.theme;
  main.querySelectorAll('details').forEach((d, i) => (d.open = open[i] ?? false));
}

document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (form.dataset.confirm && !confirm(form.dataset.confirm)) return e.preventDefault();
  if (form.matches('.setup')) return;
  e.preventDefault();
  const data = new URLSearchParams(new FormData(form, e.submitter));
  const chat = form.closest('.chat');
  const key = [...document.querySelectorAll('main form')].indexOf(form);
  const typed = document.activeElement?.closest('form') === form && document.activeElement.matches('input:not([type=hidden])') ? document.activeElement.name : null;
  form.querySelectorAll('button').forEach((b) => (b.disabled = true));
  if (chat) {
    let list = chat.querySelector('ol');
    if (!list) chat.querySelector('.empty').replaceWith((list = document.createElement('ol')));
    for (const [who, text] of [['you', data.get('text')], ['charlize waiting', '…']]) {
      const li = document.createElement('li');
      li.className = who;
      li.textContent = text;
      list.append(li);
    }
    form.reset();
    toEnd();
  }
  try {
    const res = await fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
    const { error } = await res.json();
    if (error) {
      say(error);
      form.querySelectorAll('button').forEach((b) => (b.disabled = false));
      if (chat) await refresh();
      return;
    }
    await refresh();
    if (form.action.includes('/settings/') && !form.action.endsWith('/widget')) say('Saved');
    if (typed) document.querySelectorAll('main form')[key]?.elements[typed]?.focus();
    if (chat) toEnd();
  } catch {
    say('Can’t reach Charlize. Is it still running?');
    form.querySelectorAll('button').forEach((b) => (b.disabled = false));
  }
});

// Fresh when you come back to it, and every five minutes, but never while you're typing.
const idle = () => !document.hidden && !main.querySelector('.setup, .waiting') && ![...main.querySelectorAll('input:not([type=hidden]), textarea')].some((i) => i === document.activeElement || i.value !== i.defaultValue);
const quietly = () => idle() && location.pathname !== '/settings' && refresh().catch(() => {});
document.addEventListener('visibilitychange', quietly);
setInterval(quietly, 5 * 60_000);
