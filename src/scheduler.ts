import type { App } from './app.ts';
import { brief } from './assistant.ts';
import { localDate, localTime, weekday } from './dates.ts';
import type { Job } from './plugin.ts';

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
/** A daily job still runs this long after its time, for when the computer was asleep. */
const LATE = 120;

/** Runs what is due. `core.jobs` remembers each last run, so a restart never sends something twice. */
export async function tick(app: App) {
  const now = app.now(), { timeZone, brief: briefAt } = app.config.value;
  const today = localDate(now, timeZone), time = localTime(now, timeZone);

  const due = (key: string, job: Pick<Job, never> & ({ every: number } | { at: string; weekday?: number })) => {
    const last = app.core.get<Record<string, string>>('jobs', {})[key];
    if ('every' in job) return !last || now.getTime() - Date.parse(last) >= job.every * 60_000 - 5_000;
    if (job.weekday !== undefined && weekday(today) !== job.weekday) return false;
    const late = minutes(time) - minutes(job.at);
    return late >= 0 && late <= LATE && last !== today;
  };
  const run = async (key: string, job: { every: number } | { at: string; weekday?: number }, work: () => unknown) => {
    if (!due(key, job)) return;
    app.core.set('jobs', { ...app.core.get<Record<string, string>>('jobs', {}), [key]: 'every' in job ? now.toISOString() : today });
    try {
      await work();
    } catch (err) {
      app.log(`job ${key}: ${(err as Error).message}`);
    }
  };

  // Jobs first: rain may already have watered the garden before the brief is written.
  for (const { id, plugin } of app.enabled()) for (const job of plugin.jobs ?? []) await run(`${id}.${job.name}`, job, () => job.run(app.context(id)));
  if (briefAt) {
    await run('brief', { at: briefAt }, async () => {
      const text = await brief(app);
      if (text) await app.notify(text);
    });
  }
}

export function startScheduler(app: App) {
  let busy = false;
  const go = async () => {
    if (busy) return;
    busy = true;
    await tick(app).catch((err: Error) => app.log(`scheduler: ${err.message}`));
    busy = false;
  };
  void go();
  const timer = setInterval(() => void go(), 60_000);
  return () => clearInterval(timer);
}
