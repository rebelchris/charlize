import { button, definePlugin, empty, html, list, row, tool, z, type Context } from 'charlize';

interface State {
  entity_id: string;
  state: string;
  attributes: { friendly_name?: string; unit_of_measurement?: string };
}

/** Only these can be switched. Locks, alarms and doors are left to Home Assistant itself. */
const SWITCHES = new Set(['light', 'switch', 'fan', 'input_boolean']);
const domain = (id: string) => id.split('.')[0]!;

const chosen = (ctx: Context) =>
  (ctx.settings.entities ?? '').split('\n').flatMap((line) => {
    const [id = '', name] = line.split('=').map((s) => s.trim());
    return /^[a-z0-9_]+\.[a-z0-9_]+$/.test(id) ? [{ id, name }] : [];
  });
const ready = (ctx: Context) => URL.canParse(ctx.settings.url ?? '') && !!ctx.settings.token && chosen(ctx).length > 0;

async function api<T>(ctx: Context, path: string, body?: unknown): Promise<T> {
  const res = await ctx.fetch(new URL(path, ctx.settings.url).href, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${ctx.settings.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new Error('Home Assistant doesn’t accept the token');
  if (!res.ok) throw new Error(`Home Assistant answered ${res.status}`);
  return (await res.json()) as T;
}

/** Only what the user picked in Settings, so the assistant sees no more than that. */
async function states(ctx: Context) {
  if (!ready(ctx)) throw new Error('Home Assistant isn’t set up in Settings yet');
  const all = new Map((await api<State[]>(ctx, '/api/states')).map((s) => [s.entity_id, s]));
  return chosen(ctx).map(({ id, name }) => {
    const s = all.get(id);
    return { id, name: name || s?.attributes.friendly_name || id, state: s?.state ?? 'not found', unit: s?.attributes.unit_of_measurement, canSwitch: SWITCHES.has(domain(id)) };
  });
}

async function turn(ctx: Context, id: string, to: 'on' | 'off') {
  if (!chosen(ctx).some((c) => c.id === id) || !SWITCHES.has(domain(id))) throw new Error(`${id} can’t be switched from here`);
  await api(ctx, `/api/services/${domain(id)}/turn_${to}`, { entity_id: id });
  return `${id} is ${to}`;
}

export default definePlugin({
  name: 'Home Assistant',
  description: 'Sensors and switches from your Home Assistant.',
  settings: {
    url: { label: 'Address', placeholder: 'http://homeassistant.local:8123' },
    token: { label: 'Long-lived access token', secret: true },
    entities: { label: 'Entities, one per line', lines: true, placeholder: 'light.kitchen\nsensor.hall_temperature = Hall' },
  },

  async widget(ctx) {
    if (!ready(ctx)) return html`${empty('Not connected yet.')}<a href="/settings">Set it up</a>`;
    return list((await states(ctx)).map((s) =>
      row({ title: s.name, end: s.canSwitch && /^(on|off)$/.test(s.state) ? button('turn', s.state === 'on' ? 'On' : 'Off', { id: s.id, to: s.state === 'on' ? 'off' : 'on' }, { quiet: s.state !== 'on' }) : html`<span>${s.state}${s.unit && ` ${s.unit}`}</span>` }),
    ));
  },

  actions: { turn: async (ctx, i) => void (await turn(ctx, i.id ?? '', i.to === 'on' ? 'on' : 'off')) },
  tools: {
    states: tool({ description: 'Sensors, lights and switches in the house, with what they show now.', input: z.object({}), run: states }),
    turn: tool({ description: 'Turns a light, switch or fan on or off. Get the id from states first.', input: z.object({ id: z.string(), to: z.enum(['on', 'off']) }), run: (ctx, i) => turn(ctx, i.id, i.to) }),
  },

  demo: () => ({
    settings: { url: 'http://homeassistant.local:8123', token: 'demo', entities: 'light.kitchen = Kitchen lights\nswitch.fan = Attic fan\nsensor.hall = Hall\nsensor.vacuum = Vacuum battery' },
    fetch: {
      '/api/states': [
        { entity_id: 'light.kitchen', state: 'on', attributes: {} },
        { entity_id: 'switch.fan', state: 'off', attributes: {} },
        { entity_id: 'sensor.hall', state: '20.6', attributes: { unit_of_measurement: '°C' } },
        { entity_id: 'sensor.vacuum', state: '84', attributes: { unit_of_measurement: '%' } },
      ] satisfies State[],
      '/api/services': [],
    },
  }),
});
