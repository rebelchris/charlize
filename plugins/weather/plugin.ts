import { addDays, definePlugin, empty, figure, formatDate, html, tool, z, type Context } from 'charlize';

interface Forecast {
  current: { temperature_2m: number; weather_code: number };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[]; uv_index_max: (number | null)[] };
}

/** The WMO codes Open-Meteo uses, in groups. */
const SKY: readonly (readonly [upTo: number, text: string])[] = [[0, 'Clear'], [2, 'Some cloud'], [3, 'Cloudy'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'], [77, 'Snow'], [82, 'Showers'], [86, 'Snow showers'], [99, 'Thunderstorms']];
const sky = (code: number) => SKY.find(([upTo]) => code <= upTo)?.[1] ?? 'Unknown';

const forecast = (ctx: Context) =>
  ctx.fetchJson<Forecast>(
    `https://api.open-meteo.com/v1/forecast?latitude=${ctx.place!.lat}&longitude=${ctx.place!.lon}&timezone=${encodeURIComponent(ctx.timeZone)}${ctx.settings.units === 'f' ? '&temperature_unit=fahrenheit' : ''}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&forecast_days=5`,
    { minutes: 20 },
  );

export default definePlugin({
  name: 'Weather',
  description: 'Now and the next few days, from Open-Meteo.',
  settings: { units: { label: 'Temperature', options: [['', 'Celsius'], ['f', 'Fahrenheit']] } },

  async widget(ctx) {
    if (!ctx.place) return html`${empty('Charlize doesn’t know where you live yet.')}<a href="/settings">Add your town</a>`;
    const { current, daily } = await forecast(ctx);
    const low = Math.min(...daily.temperature_2m_min), high = Math.max(...daily.temperature_2m_max), span = high - low || 1;
    return html`${figure(`${Math.round(current.temperature_2m)}°`, sky(current.weather_code))}
      <ul class="days">${daily.time.map((d, i) => {
        const min = daily.temperature_2m_min[i]!, max = daily.temperature_2m_max[i]!, rain = daily.precipitation_probability_max[i] ?? 0;
        return html`<li title="${sky(daily.weather_code[i]!)}"><span>${i === 0 ? 'Today' : formatDate(d, { weekday: 'short' })}</span><span class="rain">${rain >= 20 && `${rain}% rain`}</span><span>${Math.round(min)}°</span><i><b style="left:${((min - low) / span) * 100}%;right:${((high - max) / span) * 100}%"></b></i><span>${Math.round(max)}°</span></li>`;
      })}</ul>`;
  },

  tools: { forecast: tool({ description: 'Weather now and for five days where the user lives. weather_code is a WMO code.', input: z.object({}), run: (ctx) => (ctx.place ? forecast(ctx) : 'The user has not set where they live (Settings)') }) },

  async brief(ctx) {
    if (!ctx.place) return undefined;
    const { daily: d } = await forecast(ctx);
    const uv = d.uv_index_max[0] ?? 0, rain = d.precipitation_probability_max[0] ?? 0;
    return `Weather: ${sky(d.weather_code[0]!).toLowerCase()}, ${Math.round(d.temperature_2m_min[0]!)} to ${Math.round(d.temperature_2m_max[0]!)}°${rain >= 20 ? `, ${rain}% chance of rain` : ''}${uv >= 6 ? `, strong sun (UV ${Math.round(uv)})` : ''}`;
  },

  demo: (today) => ({
    fetch: {
      'open-meteo': {
        current: { temperature_2m: 19.4, weather_code: 2 },
        daily: { time: [0, 1, 2, 3, 4].map((n) => addDays(today, n)), weather_code: [2, 0, 61, 80, 1], temperature_2m_max: [22, 25, 18, 17, 21], temperature_2m_min: [12, 14, 13, 9, 10], precipitation_probability_max: [5, 0, 80, 45, 10], uv_index_max: [5, 7, 2, 3, 5] },
      } satisfies Forecast,
    },
  }),
});
