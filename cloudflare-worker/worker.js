/**
 * YARC News — Live Cloudflare Worker Backend (Zero-cost)
 *
 * Powers real-time cold-article full-text extraction, Chinese translation,
 * 10-second Signal Card, Deep Signal Interpretation, and Anthropic Claude (Opus 5.5)
 * / OpenAI-compatible API proxying for the Cloud Web App & Android APK.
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

function jsonResp(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
  });
}

function polishZh(text = '') {
  let out = String(text || '');
  for (const [re, rep] of POST_POLISH) out = out.replace(re, rep);
  return out.replace(/\s{2,}/g, ' ').trim();
}

function decodeHtml(str = '') {
  return String(str)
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
  // Try Google Translate (Cloudflare edge IPs are clean and fast!)
  try {
    const u = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' + encodeURIComponent(text.slice(0, 1200));
    const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } });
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

async function callUserLlm(messages, llm = {}, { maxTokens = 1200, temperature = 0.3 } = {}) {
  const baseUrl = String(llm.baseUrl || '').replace(/\/+$/, '');
  const apiKey = String(llm.apiKey || '').trim();
  const model = String(llm.model || '').trim();
  const format = llm.providerFormat || 'auto';
  if (!baseUrl || !apiKey || !model) throw new Error('请填写完整的 API Base URL、API Key 和模型名称');

  const isAnthropic =
    format === 'anthropic' || (format !== 'openai' && (/api\.anthropic\.com/i.test(baseUrl) || /\/messages$/i.test(baseUrl)));

  if (isAnthropic) {
    const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const chatMsgs = messages.filter((m) => m.role !== 'system');
    const body = { model, max_tokens: maxTokens, temperature, messages: chatMsgs };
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
  }

  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens }),
  });
  if (!r.ok) throw new Error(`LLM API 错误 (${r.status}): ${(await r.text()).slice(0, 180)}`);
  const data = await r.json();
  return data?.choices?.[0]?.message?.content?.trim() || '';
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

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    try {
      if (url.pathname === '/health' || url.pathname === '/') {
        return jsonResp({ ok: true, service: 'yarc-news-worker' });
      }

      if (request.method === 'POST' && url.pathname === '/reader') {
        const { article, llm } = await request.json();
        if (!article?.url) return jsonResp({ error: '缺少文章 URL' }, 400);

        const host = new URL(article.url).hostname.toLowerCase().replace(/^www\./, '');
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
          const res = await fetch(article.url, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36' },
            redirect: 'follow',
          });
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
        const { articles = [], llm } = await request.json();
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
