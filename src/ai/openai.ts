import { AiError, httpError, post, type Adapter } from './provider';

// OpenAI Chat Completions, and OpenRouter, which speaks the same format. Strict JSON schema only on OpenAI:
// support on OpenRouter depends on the model, so there the prompt and validate.ts carry the shape.
export const openai: Adapter = async (cfg, { prompt, file, schema }) => {
  const router = cfg.provider === 'openrouter';
  const label = router ? 'OpenRouter' : 'OpenAI';
  const content: object[] = [{ type: 'text', text: prompt }];
  if (file) {
    const url = `data:${file.mime};base64,${file.base64}`;
    content.push(file.mime === 'application/pdf' ? { type: 'file', file: { filename: 'receipt.pdf', file_data: url } } : { type: 'image_url', image_url: { url } });
  }
  const res = await post(router ? 'https://openrouter.ai/api/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions', label, {
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.apiKey}` },
    body: JSON.stringify({
      model: cfg.model,
      messages: [{ role: 'user', content }],
      ...(schema && !router && { response_format: { type: 'json_schema', json_schema: { name: 'receipt', strict: true, schema } } }),
    }),
  });
  if (!res.ok) throw await httpError(res, label);
  const j = await res.json();
  if (j.error) throw new AiError('other', `${label}: ${j.error.message ?? 'error'}`); // OpenRouter can report upstream errors with 200
  const text = j.choices?.[0]?.message?.content;
  if (!text) throw new AiError('bad_output', `${label} returned no answer.`);
  return text;
};
