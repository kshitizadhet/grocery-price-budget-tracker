import { AiError, httpError, post, type Adapter } from './provider';

// Google Gemini REST API. Reads images and PDFs; JSON mode keeps the answer parseable (validate.ts checks the shape).
export const gemini: Adapter = async (cfg, { prompt, file, schema }) => {
  const parts: object[] = [{ text: prompt }];
  if (file) parts.unshift({ inline_data: { mime_type: file.mime, data: file.base64 } });
  const res = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, 'Gemini', {
    headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
    body: JSON.stringify({ contents: [{ parts }], ...(schema && { generationConfig: { responseMimeType: 'application/json' } }) }),
  });
  if (!res.ok) throw await httpError(res, 'Gemini');
  const j = await res.json();
  const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  if (!text) throw new AiError('bad_output', `Gemini returned no answer${j.candidates?.[0]?.finishReason ? ` (${j.candidates[0].finishReason})` : ''}.`);
  return text;
};
