import { Bot } from 'grammy';
import type { App } from './app.ts';
import { ask } from './assistant.ts';

export interface Telegram {
  /** The bot's name, once it is connected. */
  readonly username?: string;
  readonly error?: string;
  /** Connects again after the token changed. */
  restart(): Promise<void>;
  stop(): Promise<void>;
}

/** Telegram allows 4096 characters a message. */
export function split(text: string, limit = 4000): string[] {
  const parts: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    const line = rest.lastIndexOf('\n', limit);
    const cut = line > limit / 2 ? line : limit;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return [...parts, rest];
}

export function createTelegram(app: App): Telegram {
  let bot: Bot | undefined;
  let username: string | undefined;
  let error: string | undefined;

  const connect = (token: string) => {
    const b = new Bot(token);
    // The link in Settings opens the bot with a one-time code. That chat becomes the only one that is answered.
    b.command('start', async (ctx) => {
      const { pairing, telegramChat } = app.config.value;
      if (ctx.chat.type === 'private' && !telegramChat && ctx.match === pairing) {
        app.config.save({ telegramChat: ctx.chat.id });
        await ctx.reply('Hi, it’s Charlize. You’re connected.');
      } else if (ctx.chat.id === telegramChat) await ctx.reply('You’re connected. What can I do?');
      else await ctx.reply('This is someone’s private assistant.');
    });
    b.on('message:text', async (ctx) => {
      if (ctx.chat.id !== app.config.value.telegramChat) return;
      void ctx.replyWithChatAction('typing').catch(() => {});
      // Not awaited, so the bot keeps reading while Claude thinks. ask() keeps the order.
      void ask(app, ctx.message.text)
        .then(async (answer) => {
          for (const part of split(answer)) await ctx.reply(part);
        })
        .catch((err: Error) => app.log(`telegram: ${err.message}`));
    });
    b.catch((err) => app.log(`telegram: ${err.message}`));
    return b;
  };

  app.send = async (text) => {
    const chat = app.config.value.telegramChat;
    if (!bot || !chat) return;
    for (const part of split(text)) await bot.api.sendMessage(chat, part);
  };

  return {
    get username() {
      return username;
    },
    get error() {
      return error;
    },
    async restart() {
      await bot?.stop();
      bot = username = error = undefined;
      const token = app.config.value.telegramToken;
      if (!token || app.demo) return;
      try {
        const b = connect(token);
        await b.init();
        username = b.botInfo.username;
        bot = b;
        void b.start().catch((err: Error) => {
          error = err.message;
          app.log(`telegram stopped: ${err.message}`);
        });
        app.log(`telegram: @${username}`);
      } catch (err) {
        // grammy's messages can hold the address, and with it the token.
        error = (err as Error).message.replaceAll(token, '…');
        app.log(`telegram: ${error}`);
      }
    },
    stop: async () => void (await bot?.stop()),
  };
}
