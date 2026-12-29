# Writing a plugin

A plugin is a folder with a `plugin.ts`. The folder's name is its id. There is nothing to build.

- `plugins/` holds the ones that come with Charlize.
- `data/plugins/` holds yours. Git ignores it, so updates never touch it.

Start one with `npm run new-plugin my-widget`, restart Charlize and turn it on in Settings. With `npm run dev` it restarts by itself when you change a file that is already loaded.

To use someone else's, put their folder in `data/plugins/`. **A plugin is code that runs on your computer with your rights, so read it first.**

A complete example: [`examples/bin-day/plugin.ts`](../examples/bin-day/plugin.ts).

## What goes in it

Only `name` and `description` are required.

| | |
| --- | --- |
| `widget(ctx)` | The card on the home page. Returns `html` |
| `page(ctx)` | A page of its own; the card's title links to it |
| `actions` | What your buttons and forms do: `(ctx, input) => …`. Input values are strings |
| `tools` | What the assistant can do. Each has a description, a Zod `input` and `run(ctx, input)` |
| `settings` | Fields on the Settings page. Mark keys and tokens `secret: true` |
| `brief(ctx)` | A line for the morning brief, or nothing |
| `jobs` | Work on a schedule: `every: 5` (minutes) or `at: '07:30'`, and `weekday: 0` for Sundays |
| `demo(today)` | Made-up data for `npm run demo`. The tests use it to check your widget too |

Throw an `Error` in an action or tool to say what's wrong. The user, or the assistant, sees its message.

## `ctx`

| | |
| --- | --- |
| `store.get(key, fallback)`, `store.set(key, value)` | Your own JSON file |
| `settings` | What the user filled in; empty ones are `''` |
| `today`, `time`, `now`, `timeZone` | In the user's own time zone. Dates are `2026-05-01` |
| `place` | `{ name, lat, lon }`, if the user said where they live |
| `fetchJson(url, { minutes, headers })` | JSON, kept for 10 minutes unless you say otherwise |
| `fetch(url, init)` | Anything else, with a ten second limit |
| `notify(text)` | A message in Chat, and on Telegram if it's connected |

## Showing things

`html` escapes every value you put in it, so names and notes are safe to show. Avoid `raw`.

These fit the look of the rest and all come from `'charlize'`:

- `list([row({ title, sub, start, end, href, due })])`; `due: true` marks it yellow
- `button(action, label, values)`, `tick(action, label, values, on)`
- `form(action, fields, submitLabel, values)` with `field(name, label, options)`
- `figure(number, label)`, `bars(points, description)`, `empty(text)`

Buttons and forms work without any browser code. Scripts in a widget are blocked.

## Tools

The assistant decides from the description, so say what it does and when to use it. Give it a `list` tool to look things up, and let the others take a name as well as an id: `find(items, 'basil', (x) => x.name)` does that.
