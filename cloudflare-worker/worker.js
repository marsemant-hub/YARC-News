/**
 * YARC News — Live Cloudflare Worker Backend (Zero-cost Edge)
 *
 * 1. GET  /live-feed : Real-time global AI news wire (3-minute edge cache, 24/7 fresh)
 * 2. POST /reader    : Instant full-text extraction + Chinese translation + Claude Deep Signal Interpretation
 * 3. POST /briefing  : On-demand LLM executive briefing
 * 4. POST /test-llm  : LLM connection tester
 * 5. Cron scheduled  : Reliably dispatches GitHub Actions `update-and-deploy.yml` every 20 minutes
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const RESTRICTED_DOMAINS = {
  'reuters.com': '反爬人机验证',
  'bloomberg.com': '反爬与付费墙',
  'wsj.com': '强付费墙',
  'ft.com': '强付费墙',
  'nytimes.com': '强付费墙',
  'washingtonpost.com': '强付费墙',
  'economist.com': '强付费墙',
  'theinformation.com': '强付费墙',
  'businessinsider.com': '强付费墙',
  'twitter.com': '需登录 X 查看',
  'x.com': '需登录 X 查看',
};

const RESTRICTED_PUBLISHER_REGEX =
  /\b(reuters|bloomberg|wall street journal|wsj|financial times|new york times|washington post|the information|economist|business insider|barron'?s|seeking alpha)\b/i;

const AI_KEYWORD_REGEX =
  /(人工智能|大模型|生成式|具身智能|智能体|算力|芯片|智算|千问|通义|豆包|文心|混元|盘古|星火|智谱|月之暗面|阶跃|百川|零一万物|商汤|旷视|宇树|英伟达|黄仁勋|奥特曼|马斯克|机器人|\b(AI|AIGC|AGI|LLM|GPT|ChatGPT|OpenAI|Claude|Anthropic|Gemini|DeepSeek|Qwen|Kimi|Llama|Grok|xAI|Sora|MCP|Agent|Agentic|NVIDIA|GPU|H100|H200|B200|TPU|Transformer|Hugging\s*Face|Cursor|Copilot|Codex|Mistral|Perplexity|Midjourney|Runway|Vibe\s*Coding)\b)/i;

const POST_POLISH = [
  [/法学硕士/g, '大模型'],
  [/克劳德/g, 'Claude'],
  [/詹森·?黄|延森·?黄/g, '黄仁勋'],
  [/唐纳德·?克努斯|唐·?克努斯/g, '高德纳 (Donald Knuth)'],
  [/克努斯/g, '高德纳'],
  [/^少错$/gm, 'LessWrong'],
  [/双子座/g, 'Gemini'],
  [/导入\s*AI/g, 'Import AI'],
  [/拥抱脸|抱抱脸/g, 'Hugging Face'],
  [/人工智能代理|AI\s*代理/g, 'AI Agent'],
  [/编码模型/g, '编程模型'],
  [/开放重量/g, '开源权重'],
  [/变压器架构/g, 'Transformer 架构'],
  [/([\u4e00-\u9fff])\s+([，。！？；：、）】》])/g, '$1$2'],
  [/([（【《])\s+([\u4e00-\u9fff])/g, '$1$2'],
];

const ENTITY_RULES = [
  ['OpenAI', /\b(openai|chatgpt|gpt-?\d|sora|codex|sam altman|奥特曼)\b/i],
  ['Anthropic', /\b(anthropic|claude)\b/i],
  ['Google', /\b(google|deepmind|gemini|veo|imagen|nano banana)\b|谷歌/i],
  ['NVIDIA', /\b(nvidia|cuda|blackwell|rubin|h100|h200|b200|jensen huang)\b|英伟达|黄仁勋/i],
  ['DeepSeek', /\bdeepseek\b|深度求索/i],
  ['Meta', /\b(meta ai|llama\s?\d|zuckerberg)\b/i],
  ['Microsoft', /\b(microsoft|copilot|azure ai|nadella)\b|微软|纳德拉/i],
  ['xAI', /\b(xai|grok|spacexai)\b/i],
  ['Apple', /\b(apple intelligence|siri|mlx)\b|苹果/i],
  ['Qwen', /\b(qwen|alibaba|tongyi)\b|阿里|千问|通义/i],
  ['ByteDance', /\b(bytedance|doubao|seedance|jimeng)\b|字节|豆包|即梦/i],
  ['Huawei', /\bhuawei\b|华为|盘古|昇腾/i],
];

const SIGNAL_PATTERNS = [
  {
    test: /lawsuit|sue|copyright|regulation|senator|hearing|prohibit|policy|nsa|cryptography|起诉|诉讼|版权|监管|听证会|禁止|政策|漏洞|安全/i,
    essence: '监管、版权和安全红线正在收紧，AI 行业不再是随便野蛮生长的阶段了。',
    behind: '大模型越往核心业务和敏感领域走，法律、版权和政策约束就越硬。接下来大厂拼的不只是模型能力，还得拼合规和授权成本。',
    action: '如果你在做 AI 产品或重度依赖某个模型，留意哪些能力以后会被收紧或涨价；普通人看个大方向就行。',
  },
  {
    test: /knuth|turing|lecture|skeptic|programming|改变|剧变|态度|讲座|高德纳|图灵/i,
    essence: '以前最看不上 AI 的顶尖计算机大牛，现在态度明显松动了。',
    behind: '硬核权威平时最挑剔，连他们都开始认真讨论大模型，比厂商发布会更有说服力，说明头部模型已开始胜任高难算法与推理工作。',
    action: '是个很实在的风向信号：现在把顶尖模型深度用进日常主力工作，收益最大。',
  },
  {
    test: /launch|unveil|introduces|assistant|cost|pricing|free and paid|推出|发布|上线|助手|成本|免费|付费/i,
    essence: '厂商不怎么光顾着秀参数了，现在都在拼“把成本打下来”和“塞进常用软件里”。',
    behind: '软件巨头都在把 AI 直接揉进原有高频工作流里，同时靠更便宜的模型降本并分层收费，行业进入真刀真枪拼留存和效率的阶段。',
    action: '就看一条标准：能不能帮你省掉手头的重复活？能立刻提效就试，纯换壳的直接划走。',
  },
  {
    test: /agent|agentic|mcp|codex|cursor|claude code|copilot|workflow|智能体|编程|代码|终端/i,
    essence: 'AI 正在从“陪你聊天答疑”，变成“自己动手把整件事干完”。',
    behind: '现在最卷的方向就是 Agent，谁能让 AI 更稳、更省钱地自主闭环完成多步骤真实任务，谁就能吃下最大的生产力红利。',
    action: '值得重点留意。如果你写代码、做分析或处理大量电脑操作，这类新工具值得亲自试试。',
  },
  {
    test: /image|video|voice|speech|audio|on-device|physical ai|图像|视频|语音|端侧|多模态/i,
    essence: 'AI 正在跳出纯文字聊天框，往图、视频、语音和本地设备里铺开。',
    behind: '多模态生成更可控、端侧小模型越来越强，意味着响应更快、费用更低、隐私更稳，正进入真实创作与硬件场景。',
    action: '重点看三件事：好不好控、够不够便宜、能不能本地用。',
  },
  {
    test: /open[- ]source|open[- ]weight|github|hugging face|arxiv|paper|开源|论文|权重/i,
    essence: '开源社区和最新论文又在快速追平闭源大厂的领先优势。',
    behind: '今天在开源圈和论文榜火起来的能力，基本就是未来三到六个月商业产品新功能的提前剧透。',
    action: '写代码或爱折腾的可以收藏去原项目看看；不做技术的记住能力趋势就行。',
  },
];

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS, ...extraHeaders },
  });
}

function polishZh(text = '') {
  let out = String(text || '');
  for (const [re, rep] of POST_POLISH) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, ' ').trim();
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shortHash(str = '') {
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'live_' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function getHost(rawUrl = '') {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function isRestrictedUrl(rawUrl = '') {
  const host = getHost(rawUrl);
  if (!host) return false;
  return Object.keys(RESTRICTED_DOMAINS).some((d) => host === d || host.endsWith(`.${d}`));
}

function classifyLiveItem(title = '', summary = '', category = 'media') {
  const hay = `${title} ${summary}`;
  const entities = [];
  for (const [name, re] of ENTITY_RULES) {
    if (re.test(hay)) entities.push(name);
  }
  const topics = [];
  if (/launch|release|unveil|introduc|announc|发布|推出|上线|开源/i.test(hay)) topics.push('release');
  if (/agent|agentic|mcp|codex|cursor|claude code|copilot|智能体|编程/i.test(hay)) topics.push('agent');
  if (/llm|gpt|claude|gemini|deepseek|qwen|llama|grok|大模型|推理/i.test(hay)) topics.push('llm');
  if (/image|video|audio|voice|speech|multimodal|sora|图像|视频|语音|多模态/i.test(hay)) topics.push('multimodal');
  if (/open[- ]source|open[- ]weight|github|hugging face|开源/i.test(hay)) topics.push('opensource');
  if (/funding|billion|million|lawsuit|chip|nvidia|datacenter|监管|融资|起诉|算力|芯片|数据中心|事业部|重组/i.test(hay)) topics.push('business');
  if (category === 'papers' || /arxiv|paper|benchmark|论文/i.test(hay)) topics.push('paper');
  if (topics.length === 0) topics.push('llm');

  const signalTier = entities.length >= 1 && /发布|推出|上线|禁止|起诉|开源|融资|launch|release|unveil|announce|ban|sue/i.test(hay)
    ? 'A'
    : 'B';
  return { entities: entities.slice(0, 4), topics: topics.slice(0, 3), signalTier };
}

function extractXmlTag(chunk, tag) {
  const m = chunk.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? decodeHtml(m[1]) : '';
}

function parseRssOrAtom(xml = '', limit = 20) {
  const items = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  if (itemMatches.length > 0) {
    for (const chunk of itemMatches.slice(0, limit)) {
      const title = extractXmlTag(chunk, 'title');
      const link = extractXmlTag(chunk, 'link') || extractXmlTag(chunk, 'guid');
      const desc = extractXmlTag(chunk, 'description');
      const pubStr = extractXmlTag(chunk, 'pubDate') || extractXmlTag(chunk, 'dc:date');
      const sourceTag = extractXmlTag(chunk, 'source');
      const ts = pubStr ? Date.parse(pubStr) : Date.now();
      if (title && link && /^https?:\/\//i.test(link)) {
        items.push({
          title,
          url: link,
          summary: desc.slice(0, 260),
          publishedAt: Number.isFinite(ts) ? ts : Date.now(),
          publisher: sourceTag,
        });
      }
    }
    return items;
  }

  const entryMatches = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  for (const chunk of entryMatches.slice(0, limit)) {
    const title = extractXmlTag(chunk, 'title');
    const linkHref = chunk.match(/<link\b[^>]+href=["']([^"']+)["']/i)?.[1] || '';
    const desc = extractXmlTag(chunk, 'summary') || extractXmlTag(chunk, 'content');
    const pubStr = extractXmlTag(chunk, 'published') || extractXmlTag(chunk, 'updated');
    const ts = pubStr ? Date.parse(pubStr) : Date.now();
    if (title && linkHref && /^https?:\/\//i.test(linkHref)) {
      items.push({
        title,
        url: linkHref,
        summary: desc.slice(0, 260),
        publishedAt: Number.isFinite(ts) ? ts : Date.now(),
        publisher: '',
      });
    }
  }
  return items;
}

async function fetchWithTimeout(url, opts = {}, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...opts,
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
        ...(opts.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveFeeds() {
  const now = Date.now();
  const sevenDaysAgo = now - 7 * 86_400_000;
  const rawItems = [];

  const tasks = [
    // 1. Google News Global AI 24h Live Wire
    async () => {
      const r = await fetchWithTimeout(
        'https://news.google.com/rss/search?q=(AI+OR+LLM+OR+OpenAI+OR+Anthropic+OR+DeepSeek+OR+Gemini+OR+NVIDIA)+when:1d&hl=en-US&gl=US&ceid=US:en'
      );
      if (!r.ok) return;
      const xml = await r.text();
      for (const it of parseRssOrAtom(xml, 24)) {
        if (RESTRICTED_PUBLISHER_REGEX.test(it.publisher || '') || RESTRICTED_PUBLISHER_REGEX.test(it.title)) continue;
        const cleanTitle = it.title.replace(/\s+-\s+[^-]{2,45}$/, '').trim();
        rawItems.push({
          ...it,
          title: cleanTitle || it.title,
          sourceId: 'google-news-ai-live',
          sourceName: it.publisher || 'Global AI Wire',
          category: 'media',
          lang: 'en',
        });
      }
    },
    // 2. IT之家 AI 快讯
    async () => {
      const r = await fetchWithTimeout('https://www.ithome.com/rss/');
      if (!r.ok) return;
      const xml = await r.text();
      for (const it of parseRssOrAtom(xml, 45)) {
        if (!AI_KEYWORD_REGEX.test(`${it.title} ${it.summary}`)) continue;
        rawItems.push({
          ...it,
          sourceId: 'ithome-ai',
          sourceName: 'IT之家 AI 快讯',
          category: 'chinese',
          lang: 'zh',
        });
      }
    },
    // 3. 36氪 AI 快讯
    async () => {
      const r = await fetchWithTimeout('https://36kr.com/feed');
      if (!r.ok) return;
      const xml = await r.text();
      for (const it of parseRssOrAtom(xml, 35)) {
        if (!AI_KEYWORD_REGEX.test(`${it.title} ${it.summary}`)) continue;
        rawItems.push({
          ...it,
          sourceId: '36kr-ai-flash',
          sourceName: '36氪 AI 快讯',
          category: 'chinese',
          lang: 'zh',
        });
      }
    },
    // 4. Hacker News AI (fresh 12h rising + 24h top)
    async () => {
      const since12h = Math.floor((now - 12 * 3_600_000) / 1000);
      const q = encodeURIComponent('AI OR LLM OR OpenAI OR Claude OR Gemini OR DeepSeek OR Agent OR NVIDIA');
      const r = await fetchWithTimeout(
        `https://hn.algolia.com/api/v1/search_by_date?tags=story&query=${q}&numericFilters=created_at_i>${since12h},points>5&hitsPerPage=18`
      );
      if (!r.ok) return;
      const data = await r.json();
      for (const hit of data?.hits || []) {
        const targetUrl = hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`;
        if (isRestrictedUrl(targetUrl)) continue;
        rawItems.push({
          title: hit.title || '',
          url: targetUrl,
          discussionUrl: `https://news.ycombinator.com/item?id=${hit.objectID}`,
          summary: '',
          publishedAt: (hit.created_at_i || Math.floor(now / 1000)) * 1000,
          score: hit.points || 0,
          commentsCount: hit.num_comments || 0,
          sourceId: 'hacker-news-ai',
          sourceName: 'Hacker News AI',
          category: 'community',
          lang: 'en',
        });
      }
    },
    // 5. TechCrunch AI
    async () => {
      const r = await fetchWithTimeout('https://techcrunch.com/category/artificial-intelligence/feed/');
      if (!r.ok) return;
      const xml = await r.text();
      for (const it of parseRssOrAtom(xml, 10)) {
        rawItems.push({
          ...it,
          sourceId: 'techcrunch-ai',
          sourceName: 'TechCrunch AI',
          category: 'media',
          lang: 'en',
        });
      }
    },
    // 6. The Verge AI
    async () => {
      const r = await fetchWithTimeout('https://www.theverge.com/rss/ai-artificial-intelligence/index.xml');
      if (!r.ok) return;
      const xml = await r.text();
      for (const it of parseRssOrAtom(xml, 10)) {
        rawItems.push({
          ...it,
          sourceId: 'theverge-ai',
          sourceName: 'The Verge AI',
          category: 'media',
          lang: 'en',
        });
      }
    },
    // 7. Hugging Face Daily Papers
    async () => {
      const r = await fetchWithTimeout('https://huggingface.co/api/daily_papers');
      if (!r.ok) return;
      const list = await r.json();
      for (const entry of (Array.isArray(list) ? list : []).slice(0, 10)) {
        const p = entry?.paper || entry;
        if (!p?.id || !p?.title) continue;
        const ts = p.publishedAt ? Date.parse(p.publishedAt) : now;
        rawItems.push({
          title: p.title,
          url: `https://huggingface.co/papers/${p.id}`,
          summary: (p.summary || '').slice(0, 260),
          publishedAt: Number.isFinite(ts) ? ts : now,
          score: p.upvotes || 0,
          sourceId: 'huggingface-papers',
          sourceName: 'Hugging Face 每日论文',
          category: 'papers',
          lang: 'en',
        });
      }
    },
  ];

  await Promise.allSettled(tasks.map((fn) => fn()));

  // Deduplicate by URL / normalized title & enforce strict 7-day freshness cutoff
  const seenUrls = new Set();
  const seenTitles = new Set();
  const filtered = [];
  for (const item of rawItems) {
    if (!item.title || !item.url) continue;
    if (isRestrictedUrl(item.url)) continue;
    const pubAt = Math.min(now, item.publishedAt || now);
    if (pubAt < sevenDaysAgo) continue;
    const normUrl = item.url.replace(/[?#].*$/, '').toLowerCase();
    const normTitle = item.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '').slice(0, 55);
    if (seenUrls.has(normUrl) || (normTitle && seenTitles.has(normTitle))) continue;
    seenUrls.add(normUrl);
    if (normTitle) seenTitles.add(normTitle);
    const meta = classifyLiveItem(item.title, item.summary, item.category);
    filtered.push({
      id: shortHash(item.url),
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      category: item.category,
      title: item.title,
      titleZh: item.lang === 'zh' ? item.title : '',
      summary: item.summary || '',
      summaryZh: item.lang === 'zh' ? item.summary || '' : '',
      url: item.url,
      discussionUrl: item.discussionUrl || '',
      domain: getHost(item.url),
      lang: item.lang,
      publishedAt: pubAt,
      fetchedAt: now,
      score: item.score || 0,
      commentsCount: item.commentsCount || 0,
      hotScore: (item.score || 0) + (meta.signalTier === 'A' ? 20 : 5),
      topics: meta.topics,
      entities: meta.entities,
      signalTier: meta.signalTier,
      accessStatus: 'ok',
      isLive: true,
    });
  }

  filtered.sort((a, b) => b.publishedAt - a.publishedAt);
  const top = filtered.slice(0, 60);

  // Fast parallel translation of newest English headlines at Cloudflare edge
  const toTranslate = top.filter((a) => a.lang === 'en' && !a.titleZh).slice(0, 32);
  await Promise.allSettled(
    toTranslate.map(async (a) => {
      const zh = await translateFree(a.title);
      if (zh && hasEnoughChinese(zh)) a.titleZh = zh;
    })
  );

  return {
    updatedAt: now,
    count: top.length,
    items: top,
  };
}

function extractBlocksFromHtml(html) {
  let cleaned = String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside|button)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const art = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const main = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const scope = (art && decodeHtml(art[1]).length > 400)
    ? art[1]
    : (main && decodeHtml(main[1]).length > 400)
    ? main[1]
    : cleaned;

  const blocks = [];
  const seen = new Set();
  const re = /<(h1|h2|h3|p|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = re.exec(scope)) !== null) {
    const tag = m[1].toLowerCase();
    const text = decodeHtml(m[2]);
    if (!text || text.length < (tag.startsWith('h') ? 4 : 22)) continue;
    const key = text.slice(0, 100).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    blocks.push({
      type: tag.startsWith('h') ? 'heading' : tag === 'blockquote' ? 'quote' : tag === 'li' ? 'list' : 'paragraph',
      text,
    });
    if (blocks.length >= 45) break;
  }
  return blocks;
}

function hasEnoughChinese(text = '') {
  const zh = String(text).match(/[\u4e00-\u9fff]/g) || [];
  return zh.length >= 6 || zh.length / Math.max(1, text.length) >= 0.18;
}

async function translateFree(text) {
  if (!text || hasEnoughChinese(text)) return polishZh(text);
  try {
    const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' + encodeURIComponent(text.slice(0, 1200));
    const r = await fetchWithTimeout(u, {}, 4500);
    if (r.ok) {
      const data = await r.json();
      const out = Array.isArray(data?.[0]) ? data[0].map((p) => p?.[0] || '').join('') : '';
      if (out) return polishZh(out);
    }
  } catch {
    // Fallback below
  }
  return text;
}

function resolveEffectiveLlm(clientLlm, env) {
  if (clientLlm?.enabled && clientLlm?.apiKey && clientLlm?.baseUrl && clientLlm?.model) {
    return clientLlm;
  }
  if (env?.LLM_API_KEY && env?.LLM_BASE_URL && env?.LLM_MODEL) {
    return {
      enabled: true,
      apiKey: env.LLM_API_KEY,
      baseUrl: env.LLM_BASE_URL,
      model: env.LLM_MODEL,
      providerFormat: env.LLM_PROVIDER_FORMAT || 'auto',
    };
  }
  return null;
}

function isCorruptedLlmOutput(text = '') {
  if (!text || typeof text !== 'string') return true;
  const trimmed = text.trim();
  if (!trimmed) return true;
  return /Output stopped because the token budget|finish_reason\s*=\s*length|Increase max_tokens|lower reasoning effort|token budget was used by model reasoning/i.test(
    trimmed
  );
}

async function callUserLlm(messages, llm = {}, { maxTokens = 4096, temperature = 0.3, reasoningEffort = 'low' } = {}) {
  const baseUrl = String(llm.baseUrl || '').replace(/\/+$/, '');
  const apiKey = String(llm.apiKey || '').trim();
  const model = String(llm.model || '').trim();
  const format = llm.providerFormat || 'auto';
  if (!baseUrl || !apiKey || !model) throw new Error('请填写完整的 API Base URL、API Key 和模型名称');

  const safeMaxTokens = Math.max(Number(maxTokens) || 4096, 4096);
  const isAnthropic =
    format === 'anthropic' || (format !== 'openai' && (/api\.anthropic\.com/i.test(baseUrl) || /\/messages$/i.test(baseUrl)));

  if (isAnthropic) {
    const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const chatMsgs = messages.filter((m) => m.role !== 'system');

    const runAnthropic = async (budget) => {
      const body = { model, max_tokens: budget, temperature, messages: chatMsgs };
      if (system) body.system = system;
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`Anthropic API 错误 (${r.status}): ${(await r.text()).slice(0, 180)}`);
      const data = await r.json();
      return (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    };

    let out = await runAnthropic(safeMaxTokens);
    if (isCorruptedLlmOutput(out)) out = await runAnthropic(Math.max(safeMaxTokens * 2, 8192));
    if (isCorruptedLlmOutput(out)) throw new Error('Claude 输出被思考额度截断');
    return out;
  }

  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const runOpenAi = async (budget, includeEffort) => {
    const payload = { model, messages, temperature, max_tokens: budget };
    if (includeEffort && reasoningEffort) payload.reasoning_effort = reasoningEffort;
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      if (r.status === 400 && includeEffort) return runOpenAi(budget, false);
      throw new Error(`LLM API 错误 (${r.status}): ${(await r.text()).slice(0, 180)}`);
    }
    const data = await r.json();
    const choice = data?.choices?.[0];
    return {
      content: choice?.message?.content?.trim() || '',
      finishReason: choice?.finish_reason || '',
    };
  };

  let res = await runOpenAi(safeMaxTokens, true);
  if (isCorruptedLlmOutput(res.content) || (res.finishReason === 'length' && res.content.length < 40)) {
    res = await runOpenAi(Math.max(safeMaxTokens * 2, 8192), true);
  }
  if (isCorruptedLlmOutput(res.content)) throw new Error('LLM 输出被思考额度截断');
  return res.content;
}

function buildSignalBrief(article, blocks) {
  const paras = blocks.filter((b) => b.type !== 'heading');
  const points = [];
  for (const b of paras) {
    const t = polishZh(b.textZh || b.text || '');
    if (t.length >= 28 && t.length <= 240 && !points.includes(t)) {
      points.push(t);
      if (points.length >= 3) break;
    }
  }
  if (!points.length && (article.summaryZh || article.summary)) {
    points.push(polishZh(article.summaryZh || article.summary));
  }
  return { keyPoints: points };
}

function buildBuiltinInterpretation(article, keyPoints) {
  const combined = `${article.title || ''} ${article.titleZh || ''} ${article.summary || ''} ${keyPoints.join(' ')}`;
  const matched = SIGNAL_PATTERNS.find((p) => p.test.test(combined)) || {
    essence: '这是一条来自全球 AI 一线的最新动态，说明相关产品或技术还在快速迭代。',
    behind: '单看一条新闻未必马上改天换地，但放在最近各大厂商密集更新的节奏里，能帮你摸清整个行业往哪边走。',
    action: '花 10 秒看懂大意就行；如果正好和你平时用的工具或关注方向相关，再往下看原文。',
  };
  const entities = (article.entities || []).slice(0, 2);
  const entityNote = entities.length ? `这条消息直接牵涉到 ${entities.join(' 和 ')}。` : '';
  return {
    mode: 'builtin',
    essence: `${entityNote}${matched.essence}`,
    behind: matched.behind,
    action: matched.action,
  };
}

async function dispatchGithubSync(env) {
  const token = env?.GH_DISPATCH_TOKEN;
  const repo = env?.GH_REPO || 'marsemant-hub/YARC-News';
  const workflow = env?.GH_WORKFLOW || 'update-and-deploy.yml';
  if (!token) return { ok: false, skipped: true, reason: 'GH_DISPATCH_TOKEN not configured' };

  const res = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'YARC-News-Cloudflare-Cron',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    }
  );
  return { ok: res.ok, status: res.status };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(
      dispatchGithubSync(env).catch((err) => {
        console.error('[Cron] GitHub dispatch failed:', err?.message);
      })
    );
  },

  async fetch(request, env, ctx) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    try {
      if (url.pathname === '/health' || url.pathname === '/') {
        return jsonResp({
          ok: true,
          service: 'yarc-news-worker',
          liveFeed: true,
          hasDispatchToken: Boolean(env?.GH_DISPATCH_TOKEN),
          hasServerLlm: Boolean(env?.LLM_API_KEY),
          now: Date.now(),
        });
      }

      // Real-time 3-minute edge-cached Global AI Live Wire!
      if (request.method === 'GET' && url.pathname === '/live-feed') {
        const bust = url.searchParams.get('refresh') === '1';
        const cache = caches.default;
        const cacheKey = new Request(`${url.origin}/live-feed-cache-v1`, { method: 'GET' });
        if (!bust) {
          const cached = await cache.match(cacheKey);
          if (cached) return cached;
        }
        const payload = await fetchLiveFeeds();
        const resp = jsonResp(payload, 200, {
          'Cache-Control': 'public, max-age=180',
        });
        ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        return resp;
      }

      if (request.method === 'POST' && url.pathname === '/reader') {
        const { article, llm: clientLlm } = await request.json();
        if (!article?.url) return jsonResp({ error: '缺少文章 URL' }, 400);
        const llm = resolveEffectiveLlm(clientLlm, env);

        const host = getHost(article.url);
        for (const [dom, reason] of Object.entries(RESTRICTED_DOMAINS)) {
          if (host === dom || host.endsWith(`.${dom}`)) {
            return jsonResp({
              article,
              reader: {
                articleId: article.id,
                title: article.title,
                titleZh: article.titleZh || article.title,
                blocks: [],
                restricted: true,
                restrictedReason: reason,
                sourceMethod: 'restricted',
              },
            });
          }
        }

        let blocks = [];
        let sourceMethod = 'direct';
        try {
          const res = await fetchWithTimeout(article.url, { redirect: 'follow' }, 10_000);
          const html = await res.text();
          if (res.status === 401 || res.status === 403 || res.status === 429 || /verify you are human|datadome|访问暂时受限/i.test(html.slice(0, 15000))) {
            return jsonResp({
              article,
              reader: {
                articleId: article.id,
                title: article.title,
                titleZh: article.titleZh || article.title,
                blocks: [],
                restricted: true,
                restrictedReason: `目标站点访问受限 (${res.status})`,
                sourceMethod: 'restricted',
              },
            });
          }
          blocks = extractBlocksFromHtml(html);
        } catch {
          blocks = [];
        }

        if (blocks.length < 3) {
          try {
            const jinaRes = await fetchWithTimeout(`https://r.jina.ai/${article.url}`, { headers: { Accept: 'text/plain' } }, 10_000);
            if (jinaRes.ok) {
              const md = await jinaRes.text();
              const bodyMd = md.replace(/^Title:[\s\S]*?Markdown Content:\s*/i, '');
              const jBlocks = bodyMd
                .split(/\n{2,}/)
                .map((c) => c.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim())
                .filter((t) => t.length >= 22)
                .slice(0, 35)
                .map((t) => ({ type: /^#{1,3}\s+/.test(t) ? 'heading' : 'paragraph', text: t.replace(/^#{1,3}\s+/, '') }));
              if (jBlocks.length > blocks.length) {
                blocks = jBlocks;
                sourceMethod = 'jina';
              }
            }
          } catch {
            // keep direct blocks
          }
        }

        if (blocks.length === 0 && article.summary) {
          blocks = [{ type: 'paragraph', text: article.summary }];
          sourceMethod = 'summary_fallback';
        }

        const titleZh = article.lang === 'zh'
          ? article.title
          : article.titleZh && hasEnoughChinese(article.titleZh)
          ? polishZh(article.titleZh)
          : await translateFree(article.title);

        const translatedBlocks = article.lang === 'zh'
          ? blocks.map((b) => ({ ...b, textZh: b.text }))
          : await Promise.all(
              blocks.slice(0, 35).map(async (b) => ({
                ...b,
                textZh: await translateFree(b.text),
              }))
            );

        const signalBrief = buildSignalBrief(article, translatedBlocks);
        let interpretation = buildBuiltinInterpretation(article, signalBrief.keyPoints);

        if (llm?.enabled && llm?.apiKey && llm?.baseUrl && llm?.model) {
          try {
            const excerpt = translatedBlocks.slice(0, 10).map((b) => b.textZh || b.text).join('\n').slice(0, 2000);
            const llmText = await callUserLlm(
              [
                { role: 'system', content: '你是懂 AI 行业、说话直白干练的中文情报顾问，多用短句说人话，绝不说翻译腔。' },
                {
                  role: 'user',
                  content: `请用 160-240 字大白话解读这篇文章背后的真实信号，严格分三段：\n**一句话看懂**：\n**背后的信号**：\n**要不要关心**：\n\n标题：${titleZh}\n正文节选：${excerpt}`,
                },
              ],
              llm
            );
            if (llmText) interpretation = { mode: 'llm', text: llmText, model: llm.model };
          } catch {
            // Keep instant built-in interpretation as fallback
          }
        }

        return jsonResp({
          article: { ...article, titleZh },
          reader: {
            articleId: article.id,
            title: article.title,
            titleZh,
            blocks: translatedBlocks,
            signalBrief,
            interpretation,
            sourceMethod,
            restricted: false,
            fetchedAt: Date.now(),
          },
        });
      }

      if (request.method === 'POST' && url.pathname === '/briefing') {
        const { articles = [], llm: clientLlm } = await request.json();
        const llm = resolveEffectiveLlm(clientLlm, env);
        if (!llm) return jsonResp({ error: '未配置大模型 API' }, 400);
        const list = articles
          .slice(0, 22)
          .map((a, i) => `${i + 1}. [${a.sourceName}] ${a.titleZh || a.title}`)
          .join('\n');
        const content = await callUserLlm(
          [
            { role: 'system', content: '你是资深中文 AI 情报主编，多用自然短句提炼今日核心趋势。' },
            {
              role: 'user',
              content: `请基于以下最新全球 AI 动态撰写一份 400-600 字的中文《今日 AI 主编综述》（分今日头条、技术与开源亮点、一句话风向判断）：\n\n${list}`,
            },
          ],
          llm,
          { maxTokens: 1600 }
        );
        return jsonResp({
          briefing: {
            date_key: new Date().toISOString().slice(0, 10),
            content,
            model: llm.model,
            article_count: articles.length,
            created_at: Date.now(),
          },
        });
      }

      if (request.method === 'POST' && url.pathname === '/test-llm') {
        const { llm } = await request.json();
        const reply = await callUserLlm([{ role: 'user', content: '请回复：连接成功' }], llm, { maxTokens: 64 });
        return jsonResp({ ok: true, reply });
      }

      return jsonResp({ error: 'Not Found' }, 404);
    } catch (err) {
      return jsonResp({ error: err?.message || 'Worker error' }, 500);
    }
  },
};
