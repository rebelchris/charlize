import { html, type Html, type Part } from './html.ts';

/**
 * Building blocks for widgets. Forms and buttons name one of the plugin's own actions;
 * "do:" is turned into the plugin's address when the page is put together.
 */
type Values = Record<string, string | number | undefined>;

const hidden = (values: Values) => Object.entries(values).map(([k, v]) => v !== undefined && html`<input type="hidden" name="${k}" value="${v}">`);

/** A button that runs an action. */
export const button = (action: string, label: Part, values: Values = {}, opts: { quiet?: boolean; confirm?: string } = {}) =>
  html`<form method="post" action="do:${action}" ${opts.confirm && html`data-confirm="${opts.confirm}"`}>${hidden(values)}<button class="${opts.quiet ? 'quiet' : 'small'}">${label}</button></form>`;

/** A round tick box that runs an action. */
export const tick = (action: string, label: string, values: Values = {}, on = false) =>
  html`<form method="post" action="do:${action}">${hidden(values)}<button class="tick" aria-label="${label}" aria-pressed="${String(on)}"></button></form>`;

/** A form that runs an action with its fields. */
export const form = (action: string, fields: Part, submit = 'Save', values: Values = {}) =>
  html`<form class="fields" method="post" action="do:${action}">${hidden(values)}${fields}<button>${submit}</button></form>`;

export interface FieldOptions {
  type?: 'text' | 'date' | 'time' | 'number' | 'url' | 'password';
  value?: string | number;
  placeholder?: string;
  required?: boolean;
  /** Show the label above the field. Otherwise it is only read by screen readers. */
  show?: boolean;
  rows?: number;
  options?: readonly (readonly [value: string, label: string])[];
  step?: string;
}

export function field(name: string, label: string, o: FieldOptions = {}): Html {
  const required = o.required && html`required`;
  const control = o.options
    ? html`<select name="${name}">${o.options.map(([v, l]) => html`<option value="${v}" ${v === String(o.value ?? '') && html`selected`}>${l}</option>`)}</select>`
    : o.rows
      ? html`<textarea name="${name}" rows="${o.rows}" placeholder="${o.placeholder ?? ''}" ${required}>
${o.value ?? ''}</textarea>`
      : html`<input name="${name}" type="${o.type ?? 'text'}" value="${o.value ?? ''}" placeholder="${o.placeholder ?? ''}" step="${o.step ?? 'any'}" autocomplete="off" ${required}>`;
  return html`<label class="field"><span class="${o.show ? '' : 'hidden'}">${label}</span>${control}</label>`;
}

/** One line in a list. `start` is usually a tick, `end` a button or a short value. */
export const row = (o: { title: Part; sub?: Part; start?: Part; end?: Part; href?: string; due?: boolean }) =>
  html`<li class="row${o.due ? ' due' : ''}">${o.start}<div class="what">${o.href ? html`<a href="${o.href}">${o.title}</a>` : html`<span>${o.title}</span>`}${o.sub && html`<small>${o.sub}</small>`}</div>${o.end}</li>`;

export const list = (rows: readonly Part[]) => html`<ul class="list">${rows}</ul>`;
export const empty = (text: Part) => html`<p class="empty">${text}</p>`;
/** A big figure with what it means next to it. */
export const figure = (value: Part, label: Part) => html`<p class="figure"><b>${value}</b> <span>${label}</span></p>`;

/** A small bar chart. The first and last label are written under it. */
export function bars(points: readonly { label: string; value: number }[], describe: string): Html {
  const max = Math.max(...points.map((p) => p.value), 0) || 1;
  return html`<figure class="bars" role="img" aria-label="${describe}"><div>${points.map((p) => html`<i style="height:${Math.max(3, Math.round((p.value / max) * 100))}%" title="${p.label}: ${p.value}"></i>`)}</div>
<figcaption><span>${points[0]?.label}</span><span>${points.length > 1 && points.at(-1)!.label}</span></figcaption></figure>`;
}
