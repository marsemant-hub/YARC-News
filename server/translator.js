import { smartFetch } from './httpClient.js';
import {
  getCachedTranslation,
  getSettings,
  getUntranslatedArticles,
  saveCachedTranslation,
  saveBriefing,
  updateArticleAiSummary,
  updateArticleTranslation,
  queryArticles,
} from './db.js';
import { postprocessChinese, preprocessForMt } from './aiGlossary.js';
import { callLlmChat, hasUsableLlmConfig } from './llmClient.js';

function isMostlyChinese(text) {
  if (!text) return true;
  const zhMatches = text.match(/[\u4e00-\u9fff]/g) || [];
  return zhMatches.length / Math.max(1, text.length) > 0.25;
}

let bingTokenCache = null;
let bingCallCounter = 1;

async function getBingSession(settings, forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && bingTokenCache && now - bingTokenCache.fetchedAt < 8 * 60_000) {
    return bingTokenCache;
  }

  const pageRes = await smartFetch(
    'https://cn.bing.com/translator',
    { timeoutMs: 10_000, forceDirect: true },
    settings
  );
  if (!pageRes.ok) throw new Error(`Bing page HTTP ${pageRes.status}`);
  const html = await pageRes.text();
  const igMatch = html.match(/IG:"([A-Z0-9]+)"/);
  const iidMatch = html.match(/data-iid="(translator\.\d+)"/);
  const paramsMatch = html.match(/params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"/);

  if (!igMatch || !paramsMatch) {
    throw new Error('Failed to parse Bing Translator token');
  }

  bingTokenCache = {
    ig: igMatch[1],
    iid: iidMatch ? iidMatch[1] : 'translator.5028',
    key: paramsMatch[1],
    token: paramsMatch[2],
    fetchedAt: now,
  };
  bingCallCounter = 1;
  return bingTokenCache;
}

async function translateViaBing(text, settings, retry = true) {
  const session = await getBingSession(settings);
  const apiUrl = `https://cn.bing.com/ttranslatev3?isVertical=1&&IG=${session.ig}&IID=${session.iid}.${bingCallCounter++}`;
  const body = new URLSearchParams({
    fromLang: 'auto-detect',
    text: text.slice(0, 950),
    to: 'zh-Hans',
    token: session.token,
    key: session.key,
  }).toString();

  const res = await smartFetch(
    apiUrl,
    {
      method: 'POST',
      forceDirect: true,
      timeoutMs: 10_000,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: 'https://cn.bing.com/translator',
      },
      body,
    },
    settings
  );

  if (!res.ok) {
    if (retry) {
      await getBingSession(settings, true);
      return translateViaBing(text, settings, false);
    }
    throw new Error(`Bing HTTP ${res.status}`);
  }

  const data = await res.json();
  if (data?.statusCode === 205 || data?.ShowCaptcha) {
    if (retry) {
      await getBingSession(settings, true);
      return translateViaBing(text, settings, false);
    }
    throw new Error('Bing token expired');
  }

  const translated = data?.[0]?.translations?.[0]?.text?.trim();
  if (!translated) throw new Error('Empty Bing translation');
  return translated;
}

async function translateViaGoogle(text, settings) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' +
    encodeURIComponent(text);
  const res = await smartFetch(
    url,
    { timeoutMs: 10_000, accept: 'application/json' },
    settings
  );
  if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error('Invalid Google Translate response');
  }
  return data[0].map((part) => (Array.isArray(part) ? part[0] : '')).join('').trim();
}

async function translateViaMyMemory(text, settings) {
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text.slice(0, 480)) +
    '&langpair=en|zh-CN';
  const res = await smartFetch(
    url,
    { timeoutMs: 10_000, accept: 'application/json' },
    settings
  );
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText?.trim();
  if (!translated || translated.toUpperCase().includes('MYMEMORY WARNING')) {
    throw new Error('MyMemory quota or invalid response');
  }
  return translated;
}

async function translateViaLlm(text, settings) {
  const result = await callLlmChat(
    [
      {
        role: 'system',
        content:
          '你是资深中文 AI 科技媒体主编。请将英文 AI 资讯翻译为自然、地道、无翻译腔的中文。规则：保留模型名与行业专有名词（如 Claude、GPT、Gemini、DeepSeek、OpenAI、Anthropic、Agent、Token、MCP、RAG 等），LLM 译为“大模型”，Jensen Huang 译为“黄仁勋”。只输出译文，不要解释。',
      },
      { role: 'user', content: text },
    ],
    settings,
    { temperature: 0.2, maxTokens: 900 }
  );
  return postprocessChinese(result, []);
}

export async function translateText(text, settingsOverride = null, { preferFree = false } = {}) {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (isMostlyChinese(clean)) return postprocessChinese(clean, []);

  const cached = getCachedTranslation(clean);
  if (cached) return postprocessChinese(cached, []);

  const settings = settingsOverride || getSettings();

  let result = '';

  // 1. If user configured an LLM API key and not bulk-free mode, use LLM (e.g. Claude Opus 5.5) for idiomatic Chinese
  if (!preferFree && hasUsableLlmConfig(settings)) {
    try {
      result = await translateViaLlm(clean, settings);
    } catch {
      result = '';
    }
  }

  // 2. Zero-config free translation with AI terminology protection & post-polishing
  if (!result) {
    const { text: prepared, placeholders } = preprocessForMt(clean);
    let rawTranslated = '';
    try {
      rawTranslated = await translateViaBing(prepared, settings);
    } catch {
      try {
        rawTranslated = await translateViaGoogle(prepared, settings);
      } catch {
        try {
          rawTranslated = await translateViaMyMemory(prepared, settings);
        } catch {
          return '';
        }
      }
    }
    if (rawTranslated) {
      result = postprocessChinese(rawTranslated, placeholders);
    }
  }

  if (result) {
    saveCachedTranslation(clean, result);
  }
  return result;
}

export async function translateUntranslatedBatch(limit = 40, onProgress = () => {}) {
  const settings = getSettings();
  if (settings.auto_translate !== 'true') {
    return { translated: 0 };
  }

  const rows = getUntranslatedArticles(limit);
  if (!rows.length) return { translated: 0 };

  let translatedCount = 0;
  const CONCURRENCY = 4;
  const queue = [...rows];

  async function worker() {
    while (queue.length > 0) {
      const row = queue.shift();
      if (!row) break;
      try {
        const titleZh = await translateText(row.title, settings, { preferFree: true });
        let summaryZh = row.summary_zh || '';
        if (titleZh && row.summary && !summaryZh && row.summary.length <= 420) {
          summaryZh = await translateText(row.summary, settings, { preferFree: true });
        }
        if (titleZh) {
          updateArticleTranslation(row.id, { titleZh, summaryZh });
          translatedCount++;
          onProgress({ translated: translatedCount, total: rows.length });
        }
      } catch {
        // Skip failed item silently
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, () => worker()));
  return { translated: translatedCount };
}

export async function translateSingleArticle(article) {
  const settings = getSettings();
  const titleZh = article.titleZh || (await translateText(article.title, settings));
  const summaryZh = article.summary
    ? article.summaryZh || (await translateText(article.summary, settings))
    : '';
  return updateArticleTranslation(article.id, {
    titleZh: titleZh || article.title,
    summaryZh,
  });
}

export async function generateArticleAiSummary(article) {
  const settings = getSettings();
  const prompt = `你是一名资深全球 AI 行业情报分析师。请用简洁精准的中文总结以下 AI 资讯，严格输出 3 条要点（每条不超过 45 字）：
1. **核心进展**：发生了什么（发布了什么模型/产品/论文/事件）
2. **关键亮点**：核心技术指标或差异化优势
3. **行业意义**：对开发者、用户或行业的实际影响

标题：${article.title}
来源：${article.sourceName}
摘要：${article.summary || '（无详细摘要，请根据标题与来源分析）'}
链接：${article.url}`;

  const result = await callLlmChat(
    [
      { role: 'system', content: '你是专业的全球 AI 情报编辑，输出客观、克制、高密度的中文总结。' },
      { role: 'user', content: prompt },
    ],
    settings
  );

  return updateArticleAiSummary(article.id, result);
}

export async function generateDailyAiBriefing() {
  const settings = getSettings();
  const { items } = queryArticles({ timeRange: '24h', sort: 'hot', limit: 25 });
  const targetItems = items.length >= 5 ? items : queryArticles({ timeRange: '3d', sort: 'hot', limit: 25 }).items;

  if (!targetItems.length) {
    throw new Error('暂无足够资讯用于生成简报，请先刷新同步信源');
  }

  const listText = targetItems
    .map(
      (a, idx) =>
        `${idx + 1}. [${a.sourceName} | ${a.category}] ${a.title}${a.summary ? ' — ' + a.summary.slice(0, 140) : ''}`
    )
    .join('\n');

  const prompt = `以下是过去 24 小时全球 AI 圈的热门资讯列表，请帮我撰写一份《今日全球 AI 情报简报》（中文，自然短句，精炼干货，总字数 400-650 字）：
包含：
- **今日头条（3-4 条）**：最重要的模型发布、大厂动向或行业大事件
- **开源与论文亮点（2-3 条）**：最值得关注的开源项目或前沿论文
- **一句话风向判断**：今天全球 AI 圈最核心的一个信号

严格格式要求：
每条新闻的小标题请用加粗单独成行，并在标题末尾附上对应素材编号（例如：**Anthropic 发布新模型** [#3]），下方紧跟 2-3 句简明解读；“一句话风向判断”不需要加编号。

资讯素材：
${listText}`;

  let content = await callLlmChat(
    [
      { role: 'system', content: '你是顶级科技媒体的 AI 主编，擅长用自然短句把繁杂的全球 AI 资讯提炼成高信号晨报。' },
      { role: 'user', content: prompt },
    ],
    settings,
    { maxTokens: 4096, reasoningEffort: 'low' }
  );

  // Replace [#N] material indices with stable article IDs [#id:xxx] so every story in the briefing is directly clickable!
  content = content.replace(/\[#(\d{1,2})\]/g, (full, numStr) => {
    const idx = Number(numStr) - 1;
    const item = targetItems[idx];
    return item ? `[#id:${item.id}]` : '';
  });

  const dateKey = new Date().toISOString().slice(0, 10);
  return saveBriefing({
    dateKey,
    content,
    model: settings.llm_model,
    articleCount: targetItems.length,
  });
}

export async function testLlmConnection(tempSettings) {
  const reply = await callLlmChat(
    [{ role: 'user', content: '请回复：连接成功' }],
    tempSettings,
    { maxTokens: 64 }
  );
  return reply;
}
