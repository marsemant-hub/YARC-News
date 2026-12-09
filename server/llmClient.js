import { smartFetch } from './httpClient.js';

export function hasUsableLlmConfig(settings) {
  if (!settings || settings.llm_enabled !== 'true') return false;
  const baseUrl = (settings.llm_base_url || '').trim();
  const model = (settings.llm_model || '').trim();
  const key = (settings.llm_api_key || '').trim();
  if (!baseUrl || !model) return false;
  if (!key && !baseUrl.includes('127.0.0.1') && !baseUrl.includes('localhost')) return false;
  return true;
}

export function isAnthropicNativeEndpoint(baseUrl = '', providerFormat = '') {
  if (providerFormat === 'anthropic') return true;
  if (providerFormat === 'openai') return false;
  return /api\.anthropic\.com/i.test(baseUrl) || /\/messages$/i.test(baseUrl);
}

export async function callLlmChat(messages, settings, { temperature = 0.3, maxTokens = 1600 } = {}) {
  const baseUrl = (settings.llm_base_url || '').replace(/\/+$/, '');
  const apiKey = (settings.llm_api_key || '').trim();
  const model = (settings.llm_model || '').trim();
  const providerFormat = settings.llm_provider_format || 'auto';

  if (!baseUrl || !model) {
    throw new Error('请先在设置中填写大模型 API 地址和模型名称');
  }
  if (!apiKey && !baseUrl.includes('127.0.0.1') && !baseUrl.includes('localhost')) {
    throw new Error('请先在设置中填写大模型 API Key');
  }

  // Native Anthropic Messages API (supports Claude Opus 5.5 / Sonnet 5.5 / etc.)
  if (isAnthropicNativeEndpoint(baseUrl, providerFormat)) {
    const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;
    const systemMsg = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n');
    const chatMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

    const body = {
      model,
      max_tokens: maxTokens,
      temperature,
      messages: chatMessages,
    };
    if (systemMsg) body.system = systemMsg;

    const res = await smartFetch(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
        timeoutMs: 45_000,
      },
      settings
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Anthropic API 错误 (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const content = Array.isArray(data?.content)
      ? data.content
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('')
          .trim()
      : '';
    if (!content) throw new Error('Claude 返回内容为空');
    return content;
  }

  // OpenAI-compatible /chat/completions API (OpenAI, OpenRouter, DeepSeek, Gemini, Relay, Ollama)
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await smartFetch(
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
      }),
      timeoutMs: 45_000,
    },
    settings
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`LLM API 错误 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('LLM 返回内容为空');
  return content;
}
