import { XMLParser } from 'fast-xml-parser';
import { smartFetch } from './httpClient.js';
import {
  getEnabledSources,
  getSettings,
  pruneOldArticles,
  refreshAllHotScores,
  updateSourceSyncStatus,
  upsertArticles,
} from './db.js';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
});

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateText(text, maxLen = 360) {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen).trimEnd() + '…';
}

function extractText(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (Array.isArray(val)) return extractText(val[0]);
  if (typeof val === 'object') {
    if (val['#text'] !== undefined) return String(val['#text']);
    if (val['@_href']) return String(val['@_href']);
  }
  return '';
}

function extractLink(entry) {
  if (!entry) return '';
  if (typeof entry.link === 'string') return entry.link.trim();
  if (Array.isArray(entry.link)) {
    const alt = entry.link.find((l) => l['@_rel'] === 'alternate' && l['@_href']);
    if (alt) return String(alt['@_href']).trim();
    const firstHref = entry.link.find((l) => l['@_href']);
    if (firstHref) return String(firstHref['@_href']).trim();
    return extractText(entry.link[0]).trim();
  }
  if (typeof entry.link === 'object' && entry.link?.['@_href']) {
    return String(entry.link['@_href']).trim();
  }
  if (typeof entry.guid === 'string' && /^https?:\/\//i.test(entry.guid)) {
    return entry.guid.trim();
  }
  if (typeof entry.guid === 'object' && entry.guid?.['#text'] && /^https?:\/\//i.test(entry.guid['#text'])) {
    return String(entry.guid['#text']).trim();
  }
  if (typeof entry.id === 'string' && /^https?:\/\//i.test(entry.id)) {
    return entry.id.trim();
  }
  return '';
}

function extractImage(entry, rawHtml = '') {
  const mediaContent = entry?.['media:content'] || entry?.['media:thumbnail'] || entry?.enclosure;
  if (mediaContent) {
    const node = Array.isArray(mediaContent) ? mediaContent[0] : mediaContent;
    const url = node?.['@_url'] || node?.['@_href'];
    if (url && /^https?:\/\//i.test(url)) return url;
  }
  if (rawHtml) {
    const m = String(rawHtml).match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
    if (m && m[1]) return m[1];
  }
  return '';
}

function parseDate(raw) {
  if (!raw) return Date.now();
  const ts = Date.parse(String(raw));
  if (Number.isNaN(ts)) return Date.now();
  // Cap future timestamps to now
  return Math.min(ts, Date.now());
}

function normalizeUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url.trim());
    // Strip common tracking query params
    const trackingParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'source'];
    for (const p of trackingParams) {
      u.searchParams.delete(p);
    }
    return u.toString();
  } catch {
    return url.trim();
  }
}

const AI_KEYWORD_REGEX =
  /\b(ai|llm|llms|gpt|claude|gemini|openai|anthropic|deepmind|mistral|llama|qwen|deepseek|grok|cursor|copilot|agent|agents|agentic|diffusion|transformer|neural|machine learning|deep learning|rag|fine-tun|inference|gpu|cuda|nvidia|hugging\s*face|multimodal|reasoning|benchmark|model|vlm|sft|rlhf|mcp|robotics|vibe coding|codex|sora|veo|midjourney|perplexity|xai)\b|人工智能|大模型|智能体|具身智能|算力|多模态|深度求索|通义千问|千问|智谱|月之暗面|豆包|文心|混元|英伟达|芯片|机器人/i;

const RESTRICTED_PUBLISHER_REGEX =
  /\b(reuters|bloomberg|wall street journal|wsj|financial times|new york times|nytimes|washington post|economist|barron'?s|the information|business insider|forbes|seeking alpha|cnbc|axios|the atlantic|new yorker)\b/i;

async function fetchRssSource(source, settings) {
  const res = await smartFetch(source.url, { timeoutMs: 16_000 }, settings);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const xml = await res.text();
  const parsed = xmlParser.parse(xml);

  let rawEntries = [];
  if (parsed?.rss?.channel?.item) {
    rawEntries = parsed.rss.channel.item;
  } else if (parsed?.feed?.entry) {
    rawEntries = parsed.feed.entry;
  } else if (parsed?.['rdf:RDF']?.item) {
    rawEntries = parsed['rdf:RDF'].item;
  }

  if (!Array.isArray(rawEntries)) {
    rawEntries = rawEntries ? [rawEntries] : [];
  }

  const items = [];
  const needAiFilter = [
    'ars-technica-ai',
    'geekpark',
    'nvidia-ai-blog',
    '36kr-ai-flash',
    'ithome-ai',
  ].includes(source.id);
  const isGoogleNews = source.id === 'google-news-ai-live';
  const maxEntries = isGoogleNews || source.id === 'ithome-ai' || source.id === '36kr-ai-flash' ? 40 : 25;

  for (const entry of rawEntries.slice(0, maxEntries)) {
    let title = stripHtml(extractText(entry.title));
    const url = normalizeUrl(extractLink(entry));
    if (!title || !url) continue;

    let displaySourceName = source.name;
    if (isGoogleNews) {
      const pubName = stripHtml(extractText(entry.source));
      if (pubName && RESTRICTED_PUBLISHER_REGEX.test(pubName)) {
        continue; // Screen out paywalled / anti-bot publishers right at ingestion
      }
      if (pubName) {
        displaySourceName = pubName;
        // Remove duplicate " - Publisher" suffix from Google News title
        const suffix = ` - ${pubName}`;
        if (title.endsWith(suffix)) {
          title = title.slice(0, -suffix.length).trim();
        }
      }
    }

    const rawDesc =
      extractText(entry.description) ||
      extractText(entry.summary) ||
      extractText(entry['content:encoded']) ||
      extractText(entry.content);
    const summary = isGoogleNews ? '' : truncateText(stripHtml(rawDesc), 360);

    if (needAiFilter && !AI_KEYWORD_REGEX.test(`${title} ${summary}`)) {
      continue;
    }

    const publishedAt = parseDate(
      extractText(entry.pubDate) ||
        extractText(entry.published) ||
        extractText(entry.updated) ||
        extractText(entry['dc:date'])
    );

    // Enforce 7-day freshness right on ingestion
    if (Date.now() - publishedAt > 7 * 86_400_000) {
      continue;
    }

    const author = stripHtml(
      extractText(entry['dc:creator']) ||
        extractText(entry.author?.name) ||
        extractText(entry.author)
    ).slice(0, 80);

    const imageUrl = extractImage(entry, rawDesc);

    items.push({
      sourceId: source.id,
      sourceName: displaySourceName,
      category: source.category,
      lang: source.lang,
      weight: source.weight,
      title,
      summary,
      url,
      author,
      imageUrl,
      publishedAt,
      score: 0,
      commentsCount: 0,
      tags: [],
    });
  }

  return items;
}

async function fetchHuggingFacePapers(source, settings) {
  const res = await smartFetch(
    source.url,
    { timeoutMs: 16_000, accept: 'application/json' },
    settings
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  return data.slice(0, 25).map((item) => {
    const paper = item.paper || item;
    const paperId = paper.id || item.id || '';
    const title = stripHtml(paper.title || item.title || '');
    const summary = truncateText(stripHtml(paper.summary || item.summary || ''), 420);
    const upvotes = Number(paper.upvotes ?? item.upvotes ?? 0);
    const numComments = Number(item.numComments ?? 0);
    const authors = Array.isArray(paper.authors)
      ? paper.authors
          .slice(0, 3)
          .map((a) => a.name || a)
          .join(', ')
      : '';
    const publishedAt = parseDate(item.publishedAt || paper.publishedAt);
    const url = paperId ? `https://huggingface.co/papers/${paperId}` : source.site_url;
    const imageUrl = item.thumbnail || '';

    return {
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      lang: 'en',
      weight: source.weight,
      title,
      summary,
      url,
      author: authors,
      imageUrl,
      publishedAt,
      score: upvotes,
      commentsCount: numComments,
      tags: ['Paper', paperId ? `arXiv:${paperId}` : 'HF'].filter(Boolean),
    };
  });
}

async function fetchHackerNewsAi(source, settings) {
  const cutoffSec = Math.floor((Date.now() - 4 * 86_400_000) / 1000);
  const cutoff12hSec = Math.floor((Date.now() - 12 * 3_600_000) / 1000);
  const queries = [
    `https://hn.algolia.com/api/v1/search_by_date?query=AI%20OR%20LLM%20OR%20OpenAI%20OR%20Anthropic%20OR%20Claude%20OR%20Gemini%20OR%20DeepSeek&tags=story&numericFilters=created_at_i>${cutoff12hSec},points>5&hitsPerPage=25`,
    `https://hn.algolia.com/api/v1/search?tags=story&numericFilters=created_at_i>${cutoffSec},points>45&hitsPerPage=60`,
    `https://hn.algolia.com/api/v1/search?query=AI%20OR%20LLM%20OR%20OpenAI%20OR%20Anthropic%20OR%20Claude%20OR%20Gemini&tags=story&numericFilters=created_at_i>${cutoffSec},points>25&hitsPerPage=40`,
  ];

  const seen = new Map();
  for (const qUrl of queries) {
    try {
      const res = await smartFetch(qUrl, { timeoutMs: 14_000, accept: 'application/json' }, settings);
      if (!res.ok) continue;
      const data = await res.json();
      for (const hit of data.hits || []) {
        if (!hit.title) continue;
        if (!AI_KEYWORD_REGEX.test(hit.title)) continue;
        const url = normalizeUrl(hit.url || `https://news.ycombinator.com/item?id=${hit.objectID}`);
        if (seen.has(url)) continue;

        const hnDiscussionUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
        seen.set(url, {
          sourceId: source.id,
          sourceName: source.name,
          category: source.category,
          lang: 'en',
          weight: source.weight,
          title: stripHtml(hit.title),
          summary: hit.url
            ? `Hacker News 热议话题（${hit.points || 0} 赞 · ${hit.num_comments || 0} 条评论）`
            : truncateText(stripHtml(hit.story_text || ''), 320),
          url,
          discussionUrl: hnDiscussionUrl,
          author: hit.author || '',
          imageUrl: '',
          publishedAt: hit.created_at_i ? hit.created_at_i * 1000 : Date.now(),
          score: Number(hit.points || 0),
          commentsCount: Number(hit.num_comments || 0),
          tags: ['HN'],
        });
      }
    } catch {
      // Try next query
    }
  }

  return Array.from(seen.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);
}

async function fetchRedditJson(source, settings) {
  const res = await smartFetch(
    source.url,
    {
      timeoutMs: 15_000,
      accept: 'application/json',
      userAgent: 'YARC-News/1.0 (Personal AI News Aggregator)',
    },
    settings
  );

  if (!res.ok) {
    // Fallback to old.reddit.com subreddit Atom/RSS feed
    const rssUrl = source.url
      .replace('://www.reddit.com/', '://old.reddit.com/')
      .replace(/\/(hot|new|top)\.json(\?.*)?$/, '/.rss');
    return fetchRssSource({ ...source, url: rssUrl }, settings);
  }

  const data = await res.json();
  const children = data?.data?.children || [];
  const items = [];

  for (const child of children) {
    const p = child?.data;
    if (!p || p.stickied || !p.title) continue;
    const url = normalizeUrl(`https://www.reddit.com${p.permalink}`);
    const summary = truncateText(stripHtml(p.selftext || ''), 340);

    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      lang: 'en',
      weight: source.weight,
      title: stripHtml(p.title),
      summary: summary || `r/LocalLLaMA 热门讨论（${p.ups || 0} 赞 · ${p.num_comments || 0} 条评论）`,
      url,
      author: p.author ? `u/${p.author}` : '',
      imageUrl: p.thumbnail && /^https?:\/\//i.test(p.thumbnail) ? p.thumbnail : '',
      publishedAt: p.created_utc ? p.created_utc * 1000 : Date.now(),
      score: Number(p.ups || p.score || 0),
      commentsCount: Number(p.num_comments || 0),
      tags: p.link_flair_text ? [p.link_flair_text] : ['Reddit'],
    });
  }

  return items.slice(0, 20);
}

export async function fetchSingleSource(source, settings) {
  try {
    let items = [];
    if (source.type === 'hf_papers') {
      items = await fetchHuggingFacePapers(source, settings);
    } else if (source.type === 'hn_api') {
      items = await fetchHackerNewsAi(source, settings);
    } else if (source.type === 'reddit_json') {
      items = await fetchRedditJson(source, settings);
    } else {
      items = await fetchRssSource(source, settings);
    }

    const { inserted, updated } = upsertArticles(items);
    updateSourceSyncStatus(source.id, {
      status: 'ok',
      error: '',
      itemCount: items.length,
    });
    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: true,
      fetched: items.length,
      inserted,
      updated,
    };
  } catch (err) {
    const msg = err?.name === 'AbortError' ? '请求超时' : err?.message || '抓取失败';
    updateSourceSyncStatus(source.id, {
      status: 'error',
      error: msg,
      itemCount: 0,
    });
    return {
      sourceId: source.id,
      sourceName: source.name,
      ok: false,
      fetched: 0,
      inserted: 0,
      updated: 0,
      error: msg,
    };
  }
}

export async function syncAllSources(onProgress = () => {}) {
  const settings = getSettings();
  const sources = getEnabledSources();
  const total = sources.length;
  let completed = 0;
  let totalInserted = 0;
  let successCount = 0;
  let failCount = 0;

  const CONCURRENCY = 6;
  const queue = [...sources];

  async function worker() {
    while (queue.length > 0) {
      const source = queue.shift();
      if (!source) break;
      const result = await fetchSingleSource(source, settings);
      completed++;
      totalInserted += result.inserted;
      if (result.ok) successCount++;
      else failCount++;

      onProgress({
        completed,
        total,
        sourceName: source.name,
        ok: result.ok,
        inserted: result.inserted,
        totalInserted,
      });
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total || 1) }, () => worker()));

  refreshAllHotScores();
  const maxDays = Math.min(7, Number(settings.max_article_days || 7));
  pruneOldArticles(maxDays);

  return {
    totalSources: total,
    successCount,
    failCount,
    totalInserted,
    finishedAt: Date.now(),
  };
}
