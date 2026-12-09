import { smartFetch } from './httpClient.js';
import { getDb, getSettings, markArticleAccessStatus, updateArticleTranslation } from './db.js';
import { translateText } from './translator.js';
import { classifyUrlAccess, detectRestrictedResponse } from './accessScreener.js';
import { polishExistingChinese } from './aiGlossary.js';

const SIGNAL_TYPE_GUIDES = {
  release: {
    label: '模型 / 产品发布',
    lens: '重点抓：新增了什么能力、核心指标或价格、是否已开放可用；可跳过公关愿景套话。',
  },
  agent: {
    label: 'Agent 与 AI 编程',
    lens: '重点抓：解决什么工程痛点、工具调用/自动化突破点、是否能直接接入工作流。',
  },
  opensource: {
    label: '开源项目 / 技术方案',
    lens: '重点抓：架构亮点、相比旧方案快或省多少、开源协议与本地部署门槛。',
  },
  business: {
    label: '商业、算力与监管',
    lens: '重点抓：资金/算力流向、监管与版权红线、对大厂竞争格局的实际影响。',
  },
  paper: {
    label: '前沿研究与论文',
    lens: '重点抓：提出了什么新方法、关键基准评测提升幅度，以及实验局限性。',
  },
  opinion: {
    label: '权威观点 / 行业长文',
    lens: '重点抓：发声者分量、立场发生了什么转折、背后的关键依据；可跳过个人轶事与铺垫。',
  },
};

function resolveSignalGuide(article) {
  const topics = article.topics || [];
  if (article.category === 'papers' || topics.includes('paper')) return SIGNAL_TYPE_GUIDES.paper;
  if (topics.includes('release')) return SIGNAL_TYPE_GUIDES.release;
  if (topics.includes('agent')) return SIGNAL_TYPE_GUIDES.agent;
  if (topics.includes('business')) return SIGNAL_TYPE_GUIDES.business;
  if (topics.includes('opensource')) return SIGNAL_TYPE_GUIDES.opensource;
  return SIGNAL_TYPE_GUIDES.opinion;
}

const HIGH_SIGNAL_REGEX =
  /(发布|推出|宣布|禁止|起诉|融资|收购|突破|拐点|变化|剧变|首次|超过|替代|开源|模型|大模型|推理|基准|评测|算法|漏洞|政策|许可|免费|定价|百万|亿美元|万美元|\b(Claude|GPT|Gemini|DeepSeek|Qwen|OpenAI|Anthropic|NVIDIA|Google|Meta|Agent|MCP|LLM|SOTA|API)\b)/i;

const FLUFF_PENALTY_REGEX =
  /(老实说|我喜欢|我打算|刮羊毛|圣诞礼物|笑话|玩笑|眼睛就开始发沉|转载自|reposted from|subscribe|newsletter|click here|cookie|all rights reserved|乔治·R·R·马丁)/i;

function splitToSentences(text) {
  if (!text) return [];
  return String(text)
    .split(/(?<=[。！？!?])\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 22);
}

function extractKeyNumbers(blocks) {
  const full = blocks.map((b) => b.textZh || b.text || '').join(' ');
  const matches = full.match(
    /(\$[\d,.]+\s*(?:亿|万|百万|十亿|B|M|K)?|\d+(?:\.\d+)?%|\d+(?:\.\d+)?\s*(?:倍|亿美元|万美元|美元|MB|GB|TB|tokens?|Token|万亿|亿参数)|202[4-7]\s*年\s*\d{1,2}\s*月)/g
  );
  if (!matches) return [];
  const unique = [];
  for (const m of matches) {
    const clean = m.trim();
    if (clean.length < 3 || unique.includes(clean)) continue;
    unique.push(clean);
    if (unique.length >= 5) break;
  }
  return unique;
}

export function buildArticleSignalBrief(article, blocks = []) {
  const guide = resolveSignalGuide(article);
  const paraBlocks = blocks.filter((b) => b.type !== 'heading');
  const fullZh = paraBlocks.map((b) => polishExistingChinese(b.textZh || b.text || '')).join('');
  const charCount = fullZh.length;
  const readingMinutes = Math.max(1, Math.round(charCount / 420));

  // Build title keyword set for relevance scoring
  const titleText = `${article.titleZh || ''} ${article.title || ''}`.toLowerCase();
  const titleKeywords = new Set(
    (titleText.match(/[a-z0-9]{3,}|[\u4e00-\u9fff]{2}/g) || []).filter(
      (w) => !['the', 'and', 'for', 'with', 'that', 'this', 'from', '关于', '以及', '如何'].includes(w)
    )
  );

  const candidates = [];
  paraBlocks.forEach((b, blockIdx) => {
    const zh = polishExistingChinese(b.textZh || b.text || '');
    if (!zh || zh.length < 24) return;
    const sentences = splitToSentences(zh);
    const units = sentences.length > 0 ? sentences : [zh];

    units.forEach((sent) => {
      if (sent.length < 24 || sent.length > 260) return;
      let score = 0;

      // High-signal AI/action terms
      const signalHits = sent.match(new RegExp(HIGH_SIGNAL_REGEX.source, 'gi')) || [];
      score += Math.min(45, signalHits.length * 14);

      // Concrete numbers/dates/money
      if (/\d+(\.\d+)?(%|倍|美元|亿|万|MB|GB|年|月)/.test(sent)) score += 16;

      // Title keyword overlap
      const lower = sent.toLowerCase();
      let overlap = 0;
      for (const kw of titleKeywords) {
        if (lower.includes(kw)) overlap++;
      }
      score += Math.min(28, overlap * 9);

      // Quote blocks often hold punchy thesis statements
      if (b.type === 'quote') score += 12;

      // Slight preference for substantive middle/late conclusions in essays (skip intro fluff)
      if (paraBlocks.length >= 6 && blockIdx >= 2) score += 6;

      // Penalize personal anecdotes & boilerplate
      if (FLUFF_PENALTY_REGEX.test(sent)) score -= 35;

      // Ideal readable length bonus
      if (sent.length >= 42 && sent.length <= 155) score += 10;

      candidates.push({ text: sent, score, blockIdx });
    });
  });

  // Select top 3 distinct high-signal takeaways, then restore narrative order
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of candidates) {
    if (picked.length >= 3) break;
    // Avoid picking two sentences from the exact same short block or near-duplicates
    const tooClose = picked.some(
      (p) =>
        p.text.slice(0, 20) === c.text.slice(0, 20) ||
        (candidates.length > 8 && p.blockIdx === c.blockIdx)
    );
    if (tooClose) continue;
    picked.push(c);
  }
  picked.sort((a, b) => a.blockIdx - b.blockIdx);

  const keyPoints = picked.map((p) => p.text);
  if (keyPoints.length === 0 && (article.summaryZh || article.summary)) {
    keyPoints.push(polishExistingChinese(article.summaryZh || article.summary));
  }

  return {
    signalType: guide.label,
    readingLens: guide.lens,
    keyPoints,
    keyNumbers: extractKeyNumbers(paraBlocks),
    entities: article.entities || [],
    charCount,
    readingMinutes,
  };
}

function decodeEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&ldquo;/gi, '“')
    .replace(/&rdquo;/gi, '”')
    .replace(/&lsquo;/gi, '‘')
    .replace(/&rsquo;/gi, '’')
    .replace(/&hellip;/gi, '…')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html) {
  return decodeEntities(String(html || '').replace(/<[^>]+>/g, ' '));
}

const NOISE_PATTERNS = [
  /^(accept|manage)\s+(all\s+)?cookies?/i,
  /^sign\s+(up|in)\s+(for|to)/i,
  /^subscribe\s+to\s+(our|the)/i,
  /^already\s+a\s+subscriber/i,
  /^advertisement$/i,
  /^skip\s+to\s+(main\s+)?content/i,
  /^all\s+rights\s+reserved/i,
  /^privacy\s+policy/i,
  /^terms\s+of\s+(service|use)/i,
  /^share\s+this\s+article/i,
  /^follow\s+us\s+on/i,
  /^read\s+more:/i,
];

function isNoiseLine(text) {
  if (!text || text.length < 18) return true;
  return NOISE_PATTERNS.some((re) => re.test(text));
}

function extractBlocksFromHtml(html) {
  if (!html) return [];

  // Remove non-content elements
  let cleaned = String(html)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|iframe|form|nav|footer|aside|template|button)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Prefer <article> or <main> if substantial
  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);

  let scope = cleaned;
  if (articleMatch && stripTags(articleMatch[1]).length > 400) {
    scope = articleMatch[1];
  } else if (mainMatch && stripTags(mainMatch[1]).length > 400) {
    scope = mainMatch[1];
  }

  // Extract headings, paragraphs, blockquotes, and list items in document order
  const blockRegex = /<(h1|h2|h3|p|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const blocks = [];
  const seen = new Set();
  let match;

  while ((match = blockRegex.exec(scope)) !== null) {
    const tag = match[1].toLowerCase();
    const rawInner = match[2];

    // Skip blocks that are almost entirely links (menus / related-posts lists)
    const linkMatches = rawInner.match(/<a\b[^>]*>[\s\S]*?<\/a>/gi) || [];
    const linkTextLen = linkMatches.reduce((acc, a) => acc + stripTags(a).length, 0);
    const fullText = stripTags(rawInner);

    if (!fullText) continue;
    if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
      if (fullText.length < 4 || fullText.length > 220) continue;
    } else {
      if (isNoiseLine(fullText)) continue;
      if (linkTextLen > 0 && linkTextLen / fullText.length > 0.78 && fullText.length < 180) {
        continue;
      }
    }

    const dedupeKey = fullText.slice(0, 120).toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    blocks.push({
      type: tag === 'h1' || tag === 'h2' || tag === 'h3' ? 'heading' : tag === 'blockquote' ? 'quote' : tag === 'li' ? 'list' : 'paragraph',
      text: fullText,
    });

    if (blocks.length >= 65) break;
  }

  return blocks;
}

function extractBlocksFromMarkdown(md) {
  if (!md) return [];
  let text = String(md);
  // Strip Jina header metadata lines ("Title:", "URL Source:", "Markdown Content:")
  const contentIdx = text.indexOf('Markdown Content:');
  if (contentIdx !== -1) {
    text = text.slice(contentIdx + 'Markdown Content:'.length);
  }

  const lines = text.split(/\r?\n/);
  const blocks = [];
  const seen = new Set();
  let buf = [];

  const flushBuf = () => {
    if (!buf.length) return;
    const joined = buf
      .join(' ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '') // remove markdown images
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // unwrap markdown links
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    buf = [];
    if (!joined || isNoiseLine(joined)) return;
    const key = joined.slice(0, 120).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    blocks.push({ type: 'paragraph', text: joined });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBuf();
      continue;
    }
    if (/^[-*_]{3,}$/.test(line)) {
      flushBuf();
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      flushBuf();
      const heading = line
        .replace(/^#{1,3}\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`]/g, '')
        .trim();
      if (heading.length >= 4 && heading.length <= 220 && !seen.has(heading.toLowerCase())) {
        seen.add(heading.toLowerCase());
        blocks.push({ type: 'heading', text: heading });
      }
      continue;
    }
    if (/^>\s+/.test(line)) {
      flushBuf();
      const quote = line
        .replace(/^>\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim();
      if (quote.length >= 20 && !seen.has(quote.toLowerCase())) {
        seen.add(quote.toLowerCase());
        blocks.push({ type: 'quote', text: quote });
      }
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      flushBuf();
      const item = line
        .replace(/^[-*+]\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`]/g, '')
        .trim();
      if (!isNoiseLine(item) && !seen.has(item.slice(0, 120).toLowerCase())) {
        seen.add(item.slice(0, 120).toLowerCase());
        blocks.push({ type: 'list', text: item });
      }
      continue;
    }
    // Skip raw image-only or bare URL lines
    if (/^!\[.*\]\(.*\)$/.test(line) || /^https?:\/\/\S+$/.test(line)) {
      continue;
    }
    buf.push(line);
    if (blocks.length >= 60) break;
  }
  flushBuf();

  return blocks.slice(0, 60);
}

async function fetchDirectHtmlBlocks(url, settings) {
  const res = await smartFetch(
    url,
    {
      timeoutMs: 14_000,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    settings
  );

  const html = await res.text().catch(() => '');
  const restriction = detectRestrictedResponse(res.status, html);
  if (restriction.restricted) {
    return { restricted: true, reason: restriction.reason, blocks: [] };
  }

  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    throw new Error('Not HTML page');
  }

  return { restricted: false, reason: '', blocks: extractBlocksFromHtml(html) };
}

async function fetchJinaReaderBlocks(url, settings) {
  const jinaUrl = `https://r.jina.ai/${url}`;
  const res = await smartFetch(
    jinaUrl,
    {
      timeoutMs: 18_000,
      accept: 'text/plain',
      headers: {
        'X-Return-Format': 'markdown',
      },
    },
    settings
  );
  if (!res.ok) throw new Error(`Jina HTTP ${res.status}`);
  const md = await res.text();
  return extractBlocksFromMarkdown(md);
}

async function translateBlocksInParallel(blocks, settings) {
  const results = blocks.map((b) => ({ ...b, textZh: '' }));
  const CONCURRENCY = 3;
  let idx = 0;

  async function worker() {
    while (idx < results.length) {
      const current = idx++;
      const block = results[current];
      try {
        const zh = await translateText(block.text, settings, { preferFree: true });
        block.textZh = zh || '';
      } catch {
        block.textZh = '';
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, results.length || 1) }, () => worker()));
  return results;
}

function hasEnoughChinese(text = '') {
  if (!text) return false;
  const zh = text.match(/[\u4e00-\u9fff]/g) || [];
  return zh.length >= 6 || zh.length / Math.max(1, text.length) >= 0.18;
}

async function ensureSignalBriefChinese(signalBrief, settings) {
  if (!signalBrief || !Array.isArray(signalBrief.keyPoints)) return signalBrief;
  const translatedPoints = [];
  for (const pt of signalBrief.keyPoints) {
    if (hasEnoughChinese(pt)) {
      translatedPoints.push(polishExistingChinese(pt));
    } else {
      try {
        const zh = await translateText(pt, settings);
        translatedPoints.push(zh ? polishExistingChinese(zh) : pt);
      } catch {
        translatedPoints.push(pt);
      }
    }
  }
  return {
    ...signalBrief,
    keyPoints: translatedPoints,
  };
}

export function getCachedReader(articleId) {
  const row = getDb()
    .prepare('SELECT * FROM article_reader_cache WHERE article_id = ?')
    .get(articleId);
  if (!row) return null;
  try {
    return {
      articleId: row.article_id,
      title: row.title,
      titleZh: row.title_zh,
      blocks: JSON.parse(row.blocks_json || '[]'),
      sourceMethod: row.source_method,
      fetchedAt: row.fetched_at,
    };
  } catch {
    return null;
  }
}

export function saveCachedReader(articleId, { title, titleZh, blocks, sourceMethod }) {
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO article_reader_cache
        (article_id, title, title_zh, blocks_json, source_method, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(articleId, title || '', titleZh || '', JSON.stringify(blocks || []), sourceMethod || 'direct', Date.now());
}

export async function getTranslatedArticleReader(article, { forceRefresh = false } = {}) {
  const settings = getSettings();

  // Screen domain first: never try to scrape or bypass known anti-bot/paywall/login-wall sites
  const domainCheck = classifyUrlAccess(article.url, settings.blocked_domains || '');
  if (domainCheck.status === 'restricted') {
    markArticleAccessStatus(article.id, 'restricted', domainCheck.reason);
    const titleZh = article.titleZh || (article.lang === 'zh' ? article.title : await translateText(article.title, settings));
    return {
      articleId: article.id,
      title: article.title,
      titleZh: titleZh || article.title,
      blocks: [],
      sourceMethod: 'restricted',
      restricted: true,
      restrictedReason: domainCheck.reason,
      fetchedAt: Date.now(),
      cached: false,
    };
  }

  if (!forceRefresh) {
    const cached = getCachedReader(article.id);
    if (cached && cached.blocks.length > 0) {
      let blocksChanged = false;
      let workingBlocks = cached.blocks.map((b) => ({
        ...b,
        textZh: b.textZh ? polishExistingChinese(b.textZh) : '',
      }));

      // If any cached English blocks failed translation earlier (e.g. during temporary rate limit), re-translate them now
      if (article.lang === 'en') {
        const untranslatedIndices = workingBlocks
          .map((b, i) => (!hasEnoughChinese(b.textZh) && b.text && b.text.length >= 12 ? i : -1))
          .filter((i) => i !== -1);

        if (untranslatedIndices.length > 0) {
          const toFix = untranslatedIndices.map((i) => workingBlocks[i]);
          const fixed = await translateBlocksInParallel(toFix, settings);
          untranslatedIndices.forEach((origIdx, k) => {
            if (fixed[k]?.textZh && hasEnoughChinese(fixed[k].textZh)) {
              workingBlocks[origIdx].textZh = polishExistingChinese(fixed[k].textZh);
              blocksChanged = true;
            }
          });
        }
      }

      const polishedTitleZh = cached.titleZh ? polishExistingChinese(cached.titleZh) : '';
      let finalTitleZh = polishedTitleZh;
      if (article.lang === 'en' && !hasEnoughChinese(finalTitleZh)) {
        const t = await translateText(article.title, settings);
        if (t) {
          finalTitleZh = polishExistingChinese(t);
          blocksChanged = true;
        }
      }

      if (blocksChanged) {
        saveCachedReader(article.id, {
          title: cached.title,
          titleZh: finalTitleZh || article.title,
          blocks: workingBlocks,
          sourceMethod: cached.sourceMethod,
        });
      }

      const rawSignalBrief = buildArticleSignalBrief(article, workingBlocks);
      const signalBrief =
        article.lang === 'en'
          ? await ensureSignalBriefChinese(rawSignalBrief, settings)
          : rawSignalBrief;

      return {
        ...cached,
        titleZh: finalTitleZh || article.title,
        blocks: workingBlocks,
        signalBrief,
        cached: true,
        restricted: false,
      };
    }
  }

  let blocks = [];
  let sourceMethod = 'direct';

  // 1. Try direct HTML extraction (with honest anti-bot / paywall detection)
  try {
    const directRes = await fetchDirectHtmlBlocks(article.url, settings);
    if (directRes.restricted) {
      markArticleAccessStatus(article.id, 'restricted', directRes.reason);
      const titleZh = article.titleZh || (article.lang === 'zh' ? article.title : await translateText(article.title, settings));
      return {
        articleId: article.id,
        title: article.title,
        titleZh: titleZh || article.title,
        blocks: [],
        sourceMethod: 'restricted',
        restricted: true,
        restrictedReason: directRes.reason,
        fetchedAt: Date.now(),
        cached: false,
      };
    }
    blocks = directRes.blocks;
  } catch {
    blocks = [];
  }

  // Compute total extracted word/char length
  const directChars = blocks.reduce((acc, b) => acc + b.text.length, 0);

  // 2. Fallback to Jina Reader ONLY for non-restricted JS-rendered pages with sparse text
  if (blocks.length < 3 || directChars < 350) {
    try {
      const jinaBlocks = await fetchJinaReaderBlocks(article.url, settings);
      const jinaText = jinaBlocks.map((b) => b.text).join(' ');
      const jinaRestriction = detectRestrictedResponse(200, jinaText);
      if (jinaRestriction.restricted) {
        markArticleAccessStatus(article.id, 'restricted', jinaRestriction.reason);
        const titleZh = article.titleZh || (article.lang === 'zh' ? article.title : await translateText(article.title, settings));
        return {
          articleId: article.id,
          title: article.title,
          titleZh: titleZh || article.title,
          blocks: [],
          sourceMethod: 'restricted',
          restricted: true,
          restrictedReason: jinaRestriction.reason,
          fetchedAt: Date.now(),
          cached: false,
        };
      }
      const jinaChars = jinaBlocks.reduce((acc, b) => acc + b.text.length, 0);
      if (jinaChars > directChars) {
        blocks = jinaBlocks;
        sourceMethod = 'jina';
      }
    } catch {
      // Keep whatever direct extraction yielded
    }
  }

  // 3. Final graceful fallback to RSS summary if site is strictly paywalled/blocked
  if (blocks.length === 0 && article.summary) {
    blocks = [{ type: 'paragraph', text: article.summary }];
    sourceMethod = 'summary_fallback';
  }

  // Translate title & blocks into Chinese
  const titleZh = article.titleZh || (article.lang === 'zh' ? article.title : await translateText(article.title, settings));
  if (titleZh && !article.titleZh && article.lang === 'en') {
    updateArticleTranslation(article.id, { titleZh });
  }

  const translatedBlocks =
    article.lang === 'zh'
      ? blocks.map((b) => ({ ...b, textZh: b.text }))
      : await translateBlocksInParallel(blocks, settings);

  const rawSignalBrief = buildArticleSignalBrief(article, translatedBlocks);
  const signalBrief =
    article.lang === 'en'
      ? await ensureSignalBriefChinese(rawSignalBrief, settings)
      : rawSignalBrief;

  const payload = {
    articleId: article.id,
    title: article.title,
    titleZh: titleZh || article.title,
    blocks: translatedBlocks,
    signalBrief,
    sourceMethod,
    fetchedAt: Date.now(),
  };

  if (translatedBlocks.length > 0 && sourceMethod !== 'summary_fallback') {
    saveCachedReader(article.id, payload);
  }

  return { ...payload, cached: false, restricted: false };
}

const externalBrowserCache = new Map();
const EXTERNAL_CACHE_TTL_MS = 15 * 60_000;

function isPrivateOrLocalHost(hostname = '') {
  const h = String(hostname).toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    h.endsWith('.local')
  );
}

function extractTitleFromHtml(html = '') {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (og?.[1]) return decodeEntities(og[1]).trim();
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (t?.[1]) return decodeEntities(t[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
  return '';
}

export async function readExternalUrl(rawUrl, { translate = true, forceRefresh = false } = {}) {
  let targetUrl = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error('无效的网页链接');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('仅支持 http / https 网页链接');
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    throw new Error('不支持内置浏览器解析本地地址');
  }

  // If this is a Google Translate wrapper link, unwrap the actual article URL for smart reading
  if (parsed.hostname.endsWith('translate.google.com') && parsed.searchParams.get('u')) {
    try {
      const inner = new URL(parsed.searchParams.get('u'));
      if (['http:', 'https:'].includes(inner.protocol) && !isPrivateOrLocalHost(inner.hostname)) {
        targetUrl = inner.toString();
        parsed = inner;
      }
    } catch {
      // keep original
    }
  }

  const cacheKey = `${targetUrl}::${translate ? 'zh' : 'orig'}`;
  if (!forceRefresh && externalBrowserCache.has(cacheKey)) {
    const hit = externalBrowserCache.get(cacheKey);
    if (Date.now() - hit.fetchedAt < EXTERNAL_CACHE_TTL_MS) {
      return { ...hit, cached: true };
    }
    externalBrowserCache.delete(cacheKey);
  }

  const settings = getSettings();
  const preCheck = classifyUrlAccess(targetUrl, settings.blocked_domains || '');
  if (preCheck.status === 'restricted') {
    return {
      url: targetUrl,
      host: parsed.hostname.replace(/^www\./, ''),
      title: parsed.hostname,
      titleZh: parsed.hostname,
      blocks: [],
      restricted: true,
      restrictedReason: preCheck.reason,
      sourceMethod: 'restricted',
      fetchedAt: Date.now(),
      cached: false,
    };
  }

  let pageTitle = '';
  let blocks = [];
  let sourceMethod = 'direct';

  try {
    const res = await smartFetch(
      targetUrl,
      {
        timeoutMs: 14_000,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      settings
    );
    const html = await res.text().catch(() => '');
    const restriction = detectRestrictedResponse(res.status, html);
    if (restriction.restricted) {
      return {
        url: targetUrl,
        host: parsed.hostname.replace(/^www\./, ''),
        title: extractTitleFromHtml(html) || parsed.hostname,
        titleZh: extractTitleFromHtml(html) || parsed.hostname,
        blocks: [],
        restricted: true,
        restrictedReason: restriction.reason,
        sourceMethod: 'restricted',
        fetchedAt: Date.now(),
        cached: false,
      };
    }
    if (res.ok && html) {
      pageTitle = extractTitleFromHtml(html);
      blocks = extractBlocksFromHtml(html);
    }
  } catch {
    blocks = [];
  }

  const directChars = blocks.reduce((acc, b) => acc + b.text.length, 0);
  if (blocks.length < 3 || directChars < 350) {
    try {
      const jinaBlocks = await fetchJinaReaderBlocks(targetUrl, settings);
      const jinaText = jinaBlocks.map((b) => b.text).join(' ');
      const jinaRestriction = detectRestrictedResponse(200, jinaText);
      if (jinaRestriction.restricted) {
        return {
          url: targetUrl,
          host: parsed.hostname.replace(/^www\./, ''),
          title: pageTitle || parsed.hostname,
          titleZh: pageTitle || parsed.hostname,
          blocks: [],
          restricted: true,
          restrictedReason: jinaRestriction.reason,
          sourceMethod: 'restricted',
          fetchedAt: Date.now(),
          cached: false,
        };
      }
      const jinaChars = jinaBlocks.reduce((acc, b) => acc + b.text.length, 0);
      if (jinaChars > directChars) {
        blocks = jinaBlocks;
        sourceMethod = 'jina';
      }
    } catch {
      // keep direct blocks
    }
  }

  const trimmedBlocks = blocks.slice(0, 65);
  const effectiveTitle = pageTitle || trimmedBlocks.find((b) => b.type === 'heading')?.text || parsed.hostname;
  const isZhPage = /[\u4e00-\u9fff]{6,}/.test(
    `${effectiveTitle} ${trimmedBlocks.slice(0, 5).map((b) => b.text).join(' ')}`
  );

  let titleZh = effectiveTitle;
  let finalBlocks = trimmedBlocks.map((b) => ({ ...b, textZh: b.text }));
  if (translate && !isZhPage) {
    try {
      const t = await translateText(effectiveTitle, settings, { preferFree: true });
      if (t) titleZh = polishExistingChinese(t);
    } catch {
      // keep original title
    }
    finalBlocks = (await translateBlocksInParallel(trimmedBlocks, settings)).map((b) => ({
      ...b,
      textZh: b.textZh ? polishExistingChinese(b.textZh) : '',
    }));
  }

  const payload = {
    url: targetUrl,
    host: parsed.hostname.replace(/^www\./, ''),
    lang: isZhPage ? 'zh' : 'en',
    title: effectiveTitle,
    titleZh,
    blocks: finalBlocks,
    restricted: false,
    restrictedReason: '',
    sourceMethod,
    fetchedAt: Date.now(),
    cached: false,
  };

  if (externalBrowserCache.size >= 40) {
    const oldestKey = externalBrowserCache.keys().next().value;
    if (oldestKey) externalBrowserCache.delete(oldestKey);
  }
  externalBrowserCache.set(cacheKey, payload);
  return payload;
}
