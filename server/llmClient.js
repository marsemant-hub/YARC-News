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

export function isCorruptedLlmOutput(text = '') {
  if (!text || typeof text !== 'string') return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /Output stopped because the token budget|finish_reason\s*=\s*length|Increase max_tokens|lower reasoning effort|token budget was used by model reasoning/i.test(
    trimmed
  );
}

export async function callLlmChat(
  messages,
  settings,
  { temperature = 0.3, maxTokens = 4096, reasoningEffort = 'low' } = {}
) {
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

  // Reasoning models (e.g. Claude Opus 5.5, o3, R1) share max_tokens between internal reasoning and final text.
  // Never allow callers to starve the budget below 4096 tokens.
  const safeMaxTokens = Math.max(Number(maxTokens) || 4096, 4096);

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

    const runAnthropic = async (budget) => {
      const body = {
        model,
        max_tokens: budget,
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
      return { content, stopReason: data?.stop_reason || '' };
    };

    let result = await runAnthropic(safeMaxTokens);
    if (isCorruptedLlmOutput(result.content)) {
      result = await runAnthropic(Math.max(safeMaxTokens * 2, 8192));
    }
    if (isCorruptedLlmOutput(result.content)) {
      throw new Error('Claude 输出被思考额度截断');
    }
    return result.content;
  }

  // OpenAI-compatible /chat/completions API (OpenAI, OpenRouter, DeepSeek, Gemini, Relay, Ollama)
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const runOpenAi = async (budget, includeReasoningEffort) => {
    const payload = {
      model,
      messages,
      temperature,
      max_tokens: budget,
    };
    if (includeReasoningEffort && reasoningEffort) {
      payload.reasoning_effort = reasoningEffort;
    }

    const res = await smartFetch(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        timeoutMs: 45_000,
      },
      settings
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      // Some strict providers reject unknown `reasoning_effort` parameter with 400 -> retry cleanly without it
      if (res.status === 400 && includeReasoningEffort) {
        return runOpenAi(budget, false);
      }
      throw new Error(`LLM API 错误 (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const choice = data?.choices?.[0];
    const content = choice?.message?.content?.trim() || '';
    const finishReason = choice?.finish_reason || '';
    return { content, finishReason };
  };

  let result = await runOpenAi(safeMaxTokens, true);
  if (isCorruptedLlmOutput(result.content) || (result.finishReason === 'length' && result.content.length < 40)) {
    result = await runOpenAi(Math.max(safeMaxTokens * 2, 8192), true);
  }
  if (isCorruptedLlmOutput(result.content)) {
    throw new Error('LLM 输出被思考额度截断，已自动回退');
  }
  return result.content;
}
