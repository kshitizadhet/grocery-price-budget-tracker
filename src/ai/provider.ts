// AI providers behind one interface (ARCHITECTURE §6). Bring your own key: stored only in this device's IndexedDB,
// never exported (backup.ts withoutKeys: only provider and model are). Adding a provider = one adapter file + one PROVIDERS entry + its CSP host.
import { db } from '../db/schema';

export type ProviderId = 'gemini' | 'anthropic' | 'openai' | 'openrouter';
export type ProviderConfig = { provider: ProviderId; model: string; apiKey: string };
/** In priority order: the first is always used, the rest are one-tap fallbacks (PRS §15.5). apiKey is '' after a restore until re-entered. */
export type AiSettings = { providers: ProviderConfig[] };

export type AiFile = { base64: string; mime: string };
export type AiRequest = { prompt: string; file: AiFile | null; schema: object | null };
/** Sends one request and returns the model's text answer. Throws AiError. */
export type Adapter = (cfg: ProviderConfig, req: AiRequest) => Promise<string>;

export type AiErrorKind = 'auth' | 'limit' | 'network' | 'bad_output' | 'other';
export class AiError extends Error {
  constructor(public kind: AiErrorKind, message: string) {
    super(message);
  }
}

// Default models are suggestions, editable in settings. shortcut: hard-coded names go stale, re-check in the Phase 5 evaluation.
export const PROVIDERS: Record<ProviderId, { label: string; model: string; keyUrl: string; load: () => Promise<Adapter> }> = {
  gemini: { label: 'Gemini', model: 'gemini-3.5-flash-lite', keyUrl: 'https://aistudio.google.com/apikey', load: () => import('./gemini').then((m) => m.gemini) },
  anthropic: { label: 'Claude', model: 'claude-haiku-5-5', keyUrl: 'https://console.anthropic.com/settings/keys', load: () => import('./anthropic').then((m) => m.anthropic) },
  openai: { label: 'OpenAI', model: 'gpt-5-mini', keyUrl: 'https://platform.openai.com/api-keys', load: () => import('./openai').then((m) => m.openai) },
  openrouter: { label: 'OpenRouter', model: '', keyUrl: 'https://openrouter.ai/settings/keys', load: () => import('./openai').then((m) => m.openai) },
};

export async function loadAiSettings(): Promise<AiSettings> {
  const s = (await db.settings.get('ai'))?.value as AiSettings | undefined;
  return { providers: s?.providers ?? [] };
}
// JSON round trip: settings may arrive as Svelte proxies, and IndexedDB needs plain data.
export const saveAiSettings = (s: AiSettings) => db.settings.put({ key: 'ai', value: JSON.parse(JSON.stringify(s)) });

export async function ask(cfg: ProviderConfig, req: AiRequest): Promise<string> {
  const run = await PROVIDERS[cfg.provider].load();
  return run(cfg, req);
}

/** A cheap round trip that proves the key and model work. */
export const testConnection = (cfg: ProviderConfig) => ask(cfg, { prompt: 'Reply with exactly: OK', file: null, schema: null });

/** Maps an HTTP failure from a fetch-based adapter to a user-facing AiError. */
export async function httpError(res: Response, label: string): Promise<AiError> {
  const body = await res.text().catch(() => '');
  let detail = body.slice(0, 200);
  try {
    const j = JSON.parse(body);
    detail = j.error?.message ?? j.message ?? detail;
  } catch { /* not JSON */ }
  const keyRefused = res.status === 401 || res.status === 403 || (res.status === 400 && /api[_ ]?key/i.test(detail));
  if (keyRefused) return new AiError('auth', `${label} refused the key. Check it in AI settings.`);
  if (res.status === 429) return new AiError('limit', `${label}'s limit is reached for now. Try again later or use another provider.`);
  return new AiError('other', `${label} error ${res.status}: ${detail}`);
}

/** POST with a network failure turned into an AiError. */
export async function post(url: string, label: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { method: 'POST', ...init });
  } catch {
    throw new AiError('network', `Couldn't reach ${label}. Check your connection.`);
  }
}
