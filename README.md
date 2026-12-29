# Charlize

A home page for your household that you host yourself, with an assistant that can use every widget on it.

![The home page, with widgets for tasks, weather, plants, meters and people](docs/home.png)

## Try it

You need Node 22.18 or newer.

```bash
git clone https://github.com/rebelchris/charlize
cd charlize
npm install
npm run demo    # made-up data, nothing is saved
npm start       # the real thing: open the link it prints
```

The link holds your key, so treat it like a password. After the first visit your browser remembers it.

## Widgets

| | |
| --- | --- |
| To do | Tasks and chores, with reminders and repeats |
| Garden | When each plant needs water. Rain counts too |
| People | Birthdays, notes, and who you meant to call |
| Notes | Lists, links and things to remember |
| Weather | Now and the next few days, from Open-Meteo |
| Meters | Electricity, water or gas, and when prepaid runs out |
| Sites | Tells you when one of your websites is down |
| Home Assistant | Sensors and switches you pick |

Turn them on and off, move them and make them wider in Settings.

Each one is a folder in [`plugins/`](plugins). Yours go in `data/plugins/`:

```bash
npm run new-plugin coffee-count
```

[How to write a plugin](docs/plugins.md)

## Chat

Add an Anthropic API key in Settings (or set `ANTHROPIC_API_KEY`) and you can type "watered the basil" or "what needs doing this weekend?". You pay Anthropic per message. Without a key, all the widgets, reminders and the morning brief still work.

For Telegram, make a bot with [@BotFather](https://t.me/BotFather), paste its token in Settings, and open the link that appears there. The bot only answers that one chat.

## Keep it running

Charlize only listens on your own computer. To open it to your network, use `HOST=0.0.0.0 npm start`. It speaks plain HTTP, so away from home put it behind [Tailscale](https://tailscale.com) or a proxy with HTTPS, not straight on the internet.

With Docker: `docker compose up -d`, then `docker compose logs` for the link.

| Variable | |
| --- | --- |
| `PORT` | 8790 |
| `HOST` | 127.0.0.1 |
| `DATA_DIR` | `data` in this folder |

## Your data

Everything you save is plain JSON in `data/`, including your keys, readable only by your user. Back up that folder and you have it all.

What leaves your computer: chat messages, the assistant's tool results and the brief go to Anthropic if you added a key; messages go through Telegram if you connected it; your town goes to Open-Meteo for the weather. The Sites and Home Assistant widgets contact the addresses you give them.

## Working on it

`npm run dev` restarts on changes, `npm test` and `npm run typecheck` check them, and `npm run site` builds the website into `dist/` (set `SITE_URL` to where it will live, for link previews).

[MIT](LICENSE). The font is [Familjen Grotesk](public/familjen-grotesk-LICENSE.txt), under the SIL Open Font License.
