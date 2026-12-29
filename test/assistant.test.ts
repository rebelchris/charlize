import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { messages } from '../src/app.ts';
import { ask, brief } from '../src/assistant.ts';
import { testApp } from './helpers.ts';

/** Stands in for the Anthropic API: gives the next answer in line and keeps what it was asked. */
const answers: { status?: number; body: unknown }[] = [];
const asked: { model: string; tools?: { name: string }[]; messages: { role: string; content: unknown }[] }[] = [];
const fake = createServer(async (req, res) => {
  let body = '';
  for await (const part of req) body += part;
  asked.push(JSON.parse(body));
  const next = answers.shift()!;
  res.writeHead(next.status ?? 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(next.body));
});
await new Promise<void>((done) => fake.listen(0, '127.0.0.1', done));
after(() => fake.close());
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;

const reply = (stop_reason: string, content: unknown[]) => ({ body: { id: 'msg_1', type: 'message', role: 'assistant', model: 'x', stop_reason, stop_sequence: null, content, usage: { input_tokens: 1, output_tokens: 1 } } });
const say = (text: string) => reply('end_turn', [{ type: 'text', text }]);

test('uses a widget’s tools, and remembers the conversation', async () => {
  const { app } = await testApp({ widgets: ['tasks'], config: { anthropicKey: 'k' } });
  answers.push(reply('tool_use', [{ type: 'tool_use', id: 't1', name: 'tasks_add', input: { title: 'Buy bread' } }]), say('Added.'), say('Bread.'));
  assert.equal(await ask(app, 'put bread on the list'), 'Added.');
  assert.deepEqual(app.context('tasks').store.get<{ title: string }[]>('tasks', []).map((t) => t.title), ['Buy bread']);
  assert.ok(asked[0]!.tools!.every((t) => t.name.startsWith('tasks_')), 'only tools of widgets that are on');

  asked.length = 0;
  await ask(app, 'what was it?');
  assert.deepEqual(asked[0]!.messages.map((m) => m.role), ['user', 'assistant', 'user']);
  assert.equal(messages(app.core).length, 4);
});

test('a tool that fails tells the model why', async () => {
  const { app } = await testApp({ widgets: ['garden'], config: { anthropicKey: 'k' } });
  asked.length = 0;
  answers.push(reply('tool_use', [{ type: 'tool_use', id: 't1', name: 'garden_water', input: { plants: ['fern'] } }]), say('Which plant?'));
  assert.equal(await ask(app, 'watered the fern'), 'Which plant?');
  assert.match(JSON.stringify(asked), /Nothing called/);
});

test('errors become an answer', async () => {
  const { app } = await testApp({ widgets: [], config: { anthropicKey: 'bad' } });
  answers.push({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
  assert.match(await ask(app, 'hi'), /doesn’t accept the API key/);
  app.config.save({ anthropicKey: '' });
  delete process.env.ANTHROPIC_API_KEY;
  assert.match(await ask(app, 'hi'), /add an Anthropic API key/);
});

test('the brief works without a key, and falls back to the facts when Claude fails', async () => {
  const { app } = await testApp({ widgets: ['tasks'] });
  assert.equal(await brief(app), undefined);
  app.context('tasks').store.set('tasks', [{ id: 'a', title: 'Bins', due: '2026-05-01' }]);
  assert.equal(await brief(app), 'To do: Bins');
  app.config.save({ anthropicKey: 'k' });
  answers.push(say('Bins today.'), { status: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'no' } } });
  assert.equal(await brief(app), 'Bins today.');
  assert.equal(await brief(app), 'To do: Bins');
});
