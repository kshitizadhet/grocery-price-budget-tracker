import { afterEach, expect, test, vi } from 'vitest';
import { gemini } from './gemini';
import { openai } from './openai';
import { AiError } from './provider';

const file = { base64: 'AAAA', mime: 'image/jpeg' };
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));
afterEach(() => vi.unstubAllGlobals());

test('gemini sends the image and key, and returns the text', async () => {
  const fetch = reply(200, { candidates: [{ content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }] });
  vi.stubGlobal('fetch', fetch);
  expect(await gemini({ provider: 'gemini', model: 'm', apiKey: 'k' }, { prompt: 'p', file, schema: {} })).toBe('{"a":1}');
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain('/models/m:generateContent');
  expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('k');
  expect(JSON.parse(init.body as string).contents[0].parts[0].inline_data).toEqual({ mime_type: 'image/jpeg', data: 'AAAA' });
});

test('openai uses a strict schema; openrouter the same format without one', async () => {
  const fetch = reply(200, { choices: [{ message: { content: 'ok' } }] });
  vi.stubGlobal('fetch', fetch);
  await openai({ provider: 'openai', model: 'm', apiKey: 'k' }, { prompt: 'p', file, schema: { type: 'object' } });
  await openai({ provider: 'openrouter', model: 'm', apiKey: 'k' }, { prompt: 'p', file, schema: { type: 'object' } });
  const [[u1, i1], [u2, i2]] = fetch.mock.calls as unknown as [string, RequestInit][];
  expect(u1).toBe('https://api.openai.com/v1/chat/completions');
  expect(JSON.parse(i1.body as string).response_format.json_schema.strict).toBe(true);
  expect(u2).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(JSON.parse(i2.body as string).response_format).toBeUndefined();
});

test('maps refused keys, limits and network failures to clear errors', async () => {
  const cfg = { provider: 'gemini' as const, model: 'm', apiKey: 'k' };
  const req = { prompt: 'p', file: null, schema: null };
  vi.stubGlobal('fetch', reply(429, { error: { message: 'quota' } }));
  await expect(gemini(cfg, req)).rejects.toMatchObject({ kind: 'limit' });
  vi.stubGlobal('fetch', reply(400, { error: { message: 'API key not valid' } }));
  await expect(gemini(cfg, req)).rejects.toMatchObject({ kind: 'auth' });
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  await expect(gemini(cfg, req)).rejects.toBeInstanceOf(AiError);
  await expect(gemini(cfg, req)).rejects.toMatchObject({ kind: 'network' });
});
