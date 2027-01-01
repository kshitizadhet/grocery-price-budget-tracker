import Anthropic from '@anthropic-ai/sdk';
import { AiError, type Adapter } from './provider';

// Claude via the official SDK. dangerouslyAllowBrowser: the design is bring-your-own-key from this device (ARCHITECTURE §6).
export const anthropic: Adapter = async (cfg, { prompt, file, schema }) => {
  const client = new Anthropic({ apiKey: cfg.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });
  const content: Anthropic.ContentBlockParam[] = [{ type: 'text', text: prompt }];
  if (file) {
    content.unshift(
      file.mime === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.base64 } }
        : { type: 'image', source: { type: 'base64', media_type: file.mime as 'image/jpeg', data: file.base64 } },
    );
  }
  let msg: Anthropic.Message;
  try {
    msg = await client.messages.create({
      model: cfg.model,
      max_tokens: 16000,
      messages: [{ role: 'user', content }],
      ...(schema && { output_config: { format: { type: 'json_schema', schema } } }),
    } as Anthropic.MessageCreateParamsNonStreaming);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new AiError('auth', 'Claude refused the key. Check it in AI settings.');
    if (e instanceof Anthropic.RateLimitError) throw new AiError('limit', "Claude's limit is reached for now. Try again later or use another provider.");
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', "Couldn't reach Claude. Check your connection.");
    if (e instanceof Anthropic.APIError) throw new AiError('other', `Claude error ${e.status ?? ''}: ${e.message}`);
    throw e;
  }
  if (msg.stop_reason === 'refusal') throw new AiError('other', 'Claude declined to read this receipt.');
  if (msg.stop_reason === 'max_tokens') throw new AiError('bad_output', "Claude's answer was cut off.");
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  if (!text) throw new AiError('bad_output', 'Claude returned no answer.');
  return text;
};
