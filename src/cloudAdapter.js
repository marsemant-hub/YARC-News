// Dual-mode Cloud Static + Live Cloudflare Worker Adapter
// Automatically activates when deployed to GitHub Pages / Cloudflare Pages / Android APK,
// while localhost/127.0.0.1 continues using the live local Node server directly.

const LS_SETTINGS = 'yarc-cloud-settings-v1';
const LS_BOOKMARKS = 'yarc-cloud-bookmarks-v1';
const LS_READ = 'yarc-cloud-read-v1';
const LS_BLOCKED = 'yarc-cloud-blocked-v1';
const LS_BRIEFING = 'yarc-cloud-llm-briefing-v1';

const staticCache = new Map();
const liveArticlesById = new Map();
let liveFeedCache = { ts: 0, items: [] };
const LIVE_FEED_CLIENT_TTL_MS = 90_000;

async function fetchLiveWorkerFeed(workerUrl, forceRefresh = false) {
  const cleanUrl = String(workerUrl || '').replace(/\/+$/, '');
  if (!cleanUrl) return [];
  if (!forceRefresh && Date.now() - liveFeedCache.ts < LIVE_FEED_CLIENT_TTL_MS && liveFeedCache.items.length > 0) {
    return liveFeedCache.items;
  }
  try {
    const res = await fetch(`${cleanUrl}/live-feed${forceRefresh ? '?refresh=1' : ''}`, {
      cache: forceRefresh ? 'no-store' : 'default',
    });
    if (!res.ok) return liveFeedCache.items || [];
    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    liveFeedCache = { ts: Date.now(), items };
    for (const it of items) {
      if (it?.id) liveArticlesById.set(it.id, it);
    }
    return items;
  } catch {
    return liveFeedCache.items || [];
  }
}

function mergeLiveAndStaticArticles(liveItems = [], staticItems = []) {
  if (!liveItems.length) return staticItems;
  const seenUrls = new Set();
  const seenTitles = new Set();
  const merged = [];

  const normUrl = (u = '') => String(u).replace(/[?#].*$/, '').toLowerCase();
  const normTitle = (t = '') => String(t).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, '').slice(0, 50);

  // Prefer static items that already have pre-cached full readers when identical URL exists,
  // while surfacing all brand-new live items right at the top!
  const staticByUrl = new Map();
  for (const s of staticItems) {
    if (s?.url) staticByUrl.set(normUrl(s.url), s);
  }

  for (const live of liveItems) {
    const nu = normUrl(live.url);
    const nt = normTitle(live.titleZh || live.title);
    if (staticByUrl.has(nu)) {
      const existing = staticByUrl.get(nu);
      if (!seenUrls.has(nu)) {
        seenUrls.add(nu);
        if (nt) seenTitles.add(nt);
        merged.push(existing);
      }
      continue;
    }
    if (seenUrls.has(nu) || (nt && seenTitles.has(nt))) continue;
    seenUrls.add(nu);
    if (nt) seenTitles.add(nt);
    merged.push(live);
  }

  for (const s of staticItems) {
    const nu = normUrl(s.url);
    const nt = normTitle(s.titleZh || s.title);
    if (seenUrls.has(nu) || (nt && seenTitles.has(nt))) continue;
    seenUrls.add(nu);
    if (nt) seenTitles.add(nt);
    merged.push(s);
  }
  return merged;
}

export function isApkMode() {
  if (typeof window === 'undefined') return false;
  if (/YARC-Android-APK/i.test(navigator.userAgent || '')) return true;
  try {
    const sp = new URLSearchParams(window.location.search);
    return sp.get('apk') === '1' || sp.get('pure') === '1';
  } catch {
    return false;
  }
}

export function isCloudMode() {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.VITE_FORCE_CLOUD === '1') return true;
  const host = window.location.hostname;
  return host !== 'localhost' && host !== '127.0.0.1' && !host.startsWith('192.168.') && !host.startsWith('10.');
}

function readJsonLs(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJsonLs(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

async function fetchStaticJson(file, bustCache = false) {
  if (!bustCache && staticCache.has(file)) {
    return staticCache.get(file);
  }
  const url = `./static-api/${file}${bustCache ? `?t=${Date.now()}` : ''}`;
  const res = await fetch(url, { cache: bustCache ? 'no-store' : 'default' });
  if (!res.ok) throw new Error(`云端数据加载失败 (${res.status})`);
  const data = await res.json();
  staticCache.set(file, data);
  return data;
}

function getMergedCloudSettings(bootstrapSettings = {}) {
  const saved = readJsonLs(LS_SETTINGS, {});
  const envWorker = import.meta.env.VITE_WORKER_URL || '';
  const merged = {
    refresh_interval_minutes: '30',
    auto_translate: 'true',
    display_lang: 'zh',
    open_mode: 'reader',
    hide_restricted: 'true',
    blocked_domains: '',
    llm_enabled: 'false',
    llm_provider_format: 'auto',
    llm_base_url: 'https://api.anthropic.com/v1',
    llm_model: 'claude-opus-5.5',
    llm_api_key: '',
    worker_url: envWorker || bootstrapSettings.worker_url || '',
    ...bootstrapSettings,
    ...saved,
  };
  return {
    ...merged,
    llm_api_key_set: Boolean(merged.llm_api_key),
  };
}

function getBookmarkSet() {
  return new Set(readJsonLs(LS_BOOKMARKS, []));
}

function getReadSet() {
  return new Set(readJsonLs(LS_READ, []));
}

function getBlockedDomains() {
  return readJsonLs(LS_BLOCKED, []);
}

function decorateArticle(a, bookmarks, readSet) {
  return {
    ...a,
    isBookmarked: bookmarks.has(a.id),
    isRead: readSet.has(a.id),
  };
}

function computeCloudStats(baseStats, articles, bookmarks, readSet) {
  const unreadCount = articles.filter((a) => !readSet.has(a.id)).length;
  return {
    ...baseStats,
    total: articles.length,
    unreadCount,
    bookmarkedCount: bookmarks.size,
  };
}

function getLlmPayload(settings) {
  if (settings.llm_enabled !== 'true' || !settings.llm_api_key) return null;
  return {
    enabled: true,
    providerFormat: settings.llm_provider_format || 'auto',
    baseUrl: settings.llm_base_url,
    apiKey: settings.llm_api_key,
    model: settings.llm_model,
  };
}

export async function handleCloudApi(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body || {};
  const u = new URL(path, 'http://local.invalid');
  const pathname = u.pathname;
  const sp = u.searchParams;

  // Bootstrap
  if (method === 'GET' && pathname === '/api/bootstrap') {
    const boot = await fetchStaticJson('bootstrap.json');
    const allArt = await fetchStaticJson('articles.json');
    const bookmarks = getBookmarkSet();
    const readSet = getReadSet();
    const settings = getMergedCloudSettings(boot.settings);
    return {
      ...boot,
      stats: computeCloudStats(boot.stats, allArt.items || [], bookmarks, readSet),
      settings: {
        ...settings,
        llm_api_key: settings.llm_api_key ? '••••••••' : '',
      },
    };
  }

  // Briefing
  if (method === 'GET' && pathname === '/api/briefing') {
    const hours = Number(sp.get('hours') || 24);
    const file = hours >= 48 ? 'briefing-48.json' : 'briefing-24.json';
    const data = await fetchStaticJson(file);
    const localLlmBriefing = readJsonLs(LS_BRIEFING, null);
    const bookmarks = getBookmarkSet();
    const readSet = getReadSet();
    return {
      ...data,
      llmBriefing: localLlmBriefing || data.llmBriefing || null,
      sections: (data.sections || []).map((sec) => ({
        ...sec,
        items: (sec.items || []).map((it) => decorateArticle(it, bookmarks, readSet)),
      })),
    };
  }

  // Cockpit
  if (method === 'GET' && (pathname === '/api/cockpit' || pathname === '/api/pulse')) {
    const data = await fetchStaticJson('cockpit.json');
    const bookmarks = getBookmarkSet();
    const readSet = getReadSet();
    return {
      ...data,
      headlines: (data.headlines || []).map((a) => decorateArticle(a, bookmarks, readSet)),
      topPapers: (data.topPapers || []).map((a) => decorateArticle(a, bookmarks, readSet)),
    };
  }

  // Articles query (merges 3-min live Cloudflare Worker feed ON TOP of static cloud snapshot!)
  if (method === 'GET' && pathname === '/api/articles') {
    const [raw, boot] = await Promise.all([
      fetchStaticJson('articles.json'),
      fetchStaticJson('bootstrap.json').catch(() => ({ settings: {} })),
    ]);
    const settings = getMergedCloudSettings(boot.settings);
    const workerUrl = (settings.worker_url || '').replace(/\/+$/, '');
    const liveItems = workerUrl ? await fetchLiveWorkerFeed(workerUrl, false) : [];
    const combinedRaw = mergeLiveAndStaticArticles(liveItems, raw.items || []);

    const bookmarks = getBookmarkSet();
    const readSet = getReadSet();
    const blocked = getBlockedDomains();

    const category = sp.get('category') || 'all';
    const topic = sp.get('topic') || 'all';
    const entity = (sp.get('entity') || '').trim();
    const search = (sp.get('search') || '').trim().toLowerCase();
    const timeRange = sp.get('timeRange') || '7d';
    const sort = sp.get('sort') || 'latest';
    const minSignal = sp.get('minSignal') || 'all';
    const onlyBookmarked = sp.get('bookmarked') === '1';
    const onlyUnread = sp.get('unread') === '1';
    const limit = Number(sp.get('limit') || 35);
    const offset = Number(sp.get('offset') || 0);

    const now = Date.now();
    const cutoff =
      timeRange === '24h'
        ? now - 24 * 3_600_000
        : timeRange === '3d'
        ? now - 3 * 86_400_000
        : timeRange === '7d'
        ? now - 7 * 86_400_000
        : 0;

    let items = combinedRaw.map((a) => decorateArticle(a, bookmarks, readSet));
    items = items.filter((a) => {
      if (!onlyBookmarked && a.domain && blocked.some((d) => a.domain === d || a.domain.endsWith(`.${d}`))) {
        return false;
      }
      if (onlyBookmarked && !a.isBookmarked) return false;
      if (onlyUnread && a.isRead) return false;
      if (category !== 'all' && a.category !== category) return false;
      if (topic !== 'all' && !(a.topics || []).includes(topic)) return false;
      if (entity && !(a.entities || []).includes(entity)) return false;
      if (minSignal === 'high' && a.signalTier !== 'S' && a.signalTier !== 'A') return false;
      if (cutoff && a.publishedAt < cutoff) return false;
      if (search) {
        const hay = `${a.title} ${a.titleZh} ${a.summary} ${a.summaryZh} ${a.sourceName} ${(a.entities || []).join(' ')}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (sort === 'hot') {
      const rank = (t) => (t === 'S' ? 3 : t === 'A' ? 2 : 1);
      items.sort((a, b) => rank(b.signalTier) - rank(a.signalTier) || (b.hotScore || 0) - (a.hotScore || 0));
    } else {
      items.sort((a, b) => b.publishedAt - a.publishedAt);
    }

    return {
      total: items.length,
      items: items.slice(offset, offset + limit),
    };
  }

  // Leaderboard (client-side 6-dimension sort & filter on all 280+ live models)
  if (method === 'GET' && pathname === '/api/leaderboard') {
    const raw = await fetchStaticJson('leaderboard.json');
    const dimension = sp.get('dimension') || 'intelligence';
    const license = sp.get('license') || 'all';
    const creator = sp.get('creator') || '';
    const search = (sp.get('search') || '').trim().toLowerCase();
    const dedupe = sp.get('dedupe') !== '0';
    const limit = Number(sp.get('limit') || 100);

    let models = [...(raw.models || [])];
    models = models.filter((m) => {
      if (dimension === 'open' && !m.isOpenWeights) return false;
      if (license === 'open' && !m.isOpenWeights) return false;
      if (license === 'closed' && m.isOpenWeights) return false;
      if (creator && m.creator !== creator) return false;
      if (search && !m.name.toLowerCase().includes(search) && !m.creator.toLowerCase().includes(search)) {
        return false;
      }
      if (dimension === 'intelligence' || dimension === 'open') return m.intelligenceIndex != null;
      if (dimension === 'coding') return m.codingScore != null;
      if (dimension === 'reasoning') return m.reasoningScore != null;
      if (dimension === 'value') return m.valueScore != null && (m.intelligenceIndex || 0) >= 38;
      if (dimension === 'speed') return m.outputSpeed != null && (m.intelligenceIndex || 0) >= 38;
      return true;
    });

    const metric = (m) =>
      dimension === 'coding'
        ? m.codingScore ?? -1
        : dimension === 'reasoning'
        ? m.reasoningScore ?? -1
        : dimension === 'value'
        ? m.valueScore ?? -1
        : dimension === 'speed'
        ? m.outputSpeed ?? -1
        : m.intelligenceIndex ?? -1;

    models.sort((a, b) => metric(b) - metric(a) || (b.intelligenceIndex ?? -1) - (a.intelligenceIndex ?? -1));

    if (dedupe) {
      const seen = new Set();
      models = models.filter((m) => {
        const k = (m.slug || m.name).toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }

    return {
      ...raw,
      total: models.length,
      models: models.slice(0, limit).map((m, i) => ({ ...m, rank: i + 1 })),
    };
  }

  // Sources list
  if (method === 'GET' && pathname === '/api/sources') {
    return fetchStaticJson('sources.json');
  }

  // In-app GitHub Repo Chinese README reader
  if (method === 'GET' && pathname === '/api/github/reader') {
    const repoName = sp.get('repo') || '';
    const safeKey = repoName.replace(/[^a-zA-Z0-9._-]/g, '__');
    try {
      const res = await fetch(`./static-api/repos/${encodeURIComponent(safeKey)}.json`);
      if (res.ok) return await res.json();
    } catch {
      // fallback
    }
    const cockpit = await fetchStaticJson('cockpit.json');
    const found = (cockpit.githubTrending || []).find((r) => r.fullName === repoName);
    return {
      repo: found || { fullName: repoName, url: `https://github.com/${repoName}`, stars: 0, descriptionZh: '' },
      blocks: [],
      interpretation: {
        mode: 'builtin',
        essence: found?.descriptionZh || found?.description || `${repoName} 开源项目`,
        behind: '近期在 GitHub 社区关注度上升的 AI 开源项目。',
        action: '可以点右上角「GitHub 原页」在内置浏览器中查看完整代码和文档。',
      },
    };
  }

  // Manual Refresh -> bust static + live worker cache for instant freshest feed!
  if (method === 'POST' && (pathname === '/api/sync' || pathname === '/api/leaderboard/sync')) {
    staticCache.clear();
    liveFeedCache = { ts: 0, items: [] };
    const boot = await fetchStaticJson('bootstrap.json', true);
    const settings = getMergedCloudSettings(boot.settings);
    const workerUrl = (settings.worker_url || '').replace(/\/+$/, '');
    await Promise.allSettled([
      fetchStaticJson('briefing-24.json', true),
      fetchStaticJson('cockpit.json', true),
      fetchStaticJson('articles.json', true),
      fetchStaticJson('leaderboard.json', true),
      workerUrl ? fetchLiveWorkerFeed(workerUrl, true) : Promise.resolve(),
    ]);
    return { ok: true, started: true };
  }

  // Article actions: reader / bookmark / read
  const artMatch = pathname.match(/^\/api\/articles\/([^/]+)\/(read|bookmark|reader)$/);
  if (artMatch) {
    const [, id, action] = artMatch;
    const allArt = await fetchStaticJson('articles.json');
    const boot = await fetchStaticJson('bootstrap.json');
    const target = liveArticlesById.get(id) || (allArt.items || []).find((a) => a.id === id);

    if (method === 'POST' && action === 'bookmark') {
      const set = getBookmarkSet();
      const next = body.isBookmarked !== undefined ? Boolean(body.isBookmarked) : !set.has(id);
      if (next) set.add(id);
      else set.delete(id);
      writeJsonLs(LS_BOOKMARKS, Array.from(set));
      const readSet = getReadSet();
      return {
        article: target ? decorateArticle(target, set, readSet) : { id, isBookmarked: next },
        stats: computeCloudStats(boot.stats, allArt.items || [], set, readSet),
      };
    }

    if (method === 'POST' && action === 'read') {
      const set = getReadSet();
      const next = body.isRead !== undefined ? Boolean(body.isRead) : true;
      if (next) set.add(id);
      else set.delete(id);
      writeJsonLs(LS_READ, Array.from(set));
      const bookmarks = getBookmarkSet();
      return {
        article: target ? decorateArticle(target, bookmarks, set) : { id, isRead: next },
        stats: computeCloudStats(boot.stats, allArt.items || [], bookmarks, set),
      };
    }

    if (method === 'GET' && action === 'reader') {
      const force = sp.get('refresh') === '1';
      const settings = getMergedCloudSettings(boot.settings);
      const llm = getLlmPayload(settings);

      // 1. Try 0ms pre-cached cloud reader JSON first (unless user forced refresh or wants live Claude interpretation)
      if (!force && !llm) {
        try {
          const cachedRes = await fetch(`./static-api/readers/${encodeURIComponent(id)}.json`);
          if (cachedRes.ok) {
            return await cachedRes.json();
          }
        } catch {
          // Fall through to live Cloudflare Worker
        }
      }

      // 2. Call live Cloudflare Worker for ANY cold/old article or live Claude Opus 5.5 interpretation!
      const workerUrl = (settings.worker_url || '').replace(/\/+$/, '');
      if (workerUrl && target) {
        const wRes = await fetch(`${workerUrl}/reader`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ article: target, llm }),
        });
        const wData = await wRes.json().catch(() => ({}));
        if (!wRes.ok) throw new Error(wData.error || `云端实时阅读接口错误 (${wRes.status})`);
        return wData;
      }

      // 3. Fallback to pre-cached JSON if available even with llm set, or clean summary fallback
      try {
        const cachedRes = await fetch(`./static-api/readers/${encodeURIComponent(id)}.json`);
        if (cachedRes.ok) return await cachedRes.json();
      } catch {
        // ignore
      }

      if (!target) throw new Error('未找到该文章');
      return {
        article: target,
        reader: {
          articleId: target.id,
          title: target.title,
          titleZh: target.titleZh || target.title,
          blocks: target.summary ? [{ type: 'paragraph', text: target.summary, textZh: target.summaryZh || target.summary }] : [],
          signalBrief: { keyPoints: [target.summaryZh || target.summary || target.titleZh || target.title] },
          interpretation: {
            mode: 'builtin',
            essence: '该篇为较早的冷门文章，尚未在云端预缓存全文。',
            behind: '在「设置 → 常规与网络」填入你的免费 Cloudflare Worker 地址后，点击任意冷门历史文章都能实时抓取并翻译全文。',
            action: '你也可以先点击右上角「Google 整页翻译」直接阅读完整中文网页。',
          },
          sourceMethod: 'summary_fallback',
          restricted: false,
        },
      };
    }
  }

  // Block domain locally
  if (method === 'POST' && pathname === '/api/domains/block') {
    const dom = String(body.domain || '').trim().toLowerCase().replace(/^www\./, '');
    const list = getBlockedDomains();
    if (dom && !list.includes(dom)) {
      list.push(dom);
      writeJsonLs(LS_BLOCKED, list);
    }
    const boot = await fetchStaticJson('bootstrap.json');
    const settings = getMergedCloudSettings(boot.settings);
    return { ok: true, domain: dom, settings };
  }

  // Settings save (persisted cleanly in device localStorage!)
  if (method === 'PUT' && pathname === '/api/settings') {
    const saved = readJsonLs(LS_SETTINGS, {});
    const next = { ...saved, ...body };
    if (next.llm_api_key === '••••••••') {
      next.llm_api_key = saved.llm_api_key || '';
    }
    writeJsonLs(LS_SETTINGS, next);
    const boot = await fetchStaticJson('bootstrap.json');
    const merged = getMergedCloudSettings(boot.settings);
    return {
      ...merged,
      llm_api_key: merged.llm_api_key ? '••••••••' : '',
    };
  }

  // Live LLM Briefing via Worker
  if (method === 'POST' && pathname === '/api/briefing/generate') {
    const boot = await fetchStaticJson('bootstrap.json');
    const settings = getMergedCloudSettings(boot.settings);
    const workerUrl = (settings.worker_url || '').replace(/\/+$/, '');
    const llm = getLlmPayload(settings);
    if (!llm) throw new Error('请先在设置中启用大模型并填入 Claude / OpenAI API Key');
    if (!workerUrl) throw new Error('云端模式调用个人 API Key 需要先在「设置 → 常规」填写你的 Cloudflare Worker 地址');
    const allArt = await fetchStaticJson('articles.json');
    const r = await fetch(`${workerUrl}/briefing`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ articles: (allArt.items || []).slice(0, 25), llm }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `生成失败 (${r.status})`);
    if (d.briefing) writeJsonLs(LS_BRIEFING, d.briefing);
    return d;
  }

  // Test LLM via Worker
  if (method === 'POST' && pathname === '/api/settings/test-llm') {
    const boot = await fetchStaticJson('bootstrap.json');
    const settings = getMergedCloudSettings(boot.settings);
    const workerUrl = (body.worker_url || settings.worker_url || '').replace(/\/+$/, '');
    const apiKey = body.llm_api_key && body.llm_api_key !== '••••••••' ? body.llm_api_key : settings.llm_api_key;
    if (!workerUrl) throw new Error('请先在「常规」里填写你的 Cloudflare Worker 地址以转发 Claude/大模型请求');
    const r = await fetch(`${workerUrl}/test-llm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        llm: {
          providerFormat: body.llm_provider_format || settings.llm_provider_format || 'auto',
          baseUrl: body.llm_base_url || settings.llm_base_url,
          apiKey,
          model: body.llm_model || settings.llm_model,
        },
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `连接失败 (${r.status})`);
    return d;
  }

  // In-app Built-In Browser Reader for cloud static web mode
  if (method === 'GET' && pathname === '/api/browser/read') {
    const rawTarget = searchParams.get('url') || '';
    if (!rawTarget) throw new Error('请提供目标网页链接');
    let targetUrl = rawTarget;
    let host = '';
    try {
      const u = new URL(targetUrl);
      if (u.hostname.endsWith('translate.google.com') && u.searchParams.get('u')) {
        targetUrl = u.searchParams.get('u');
        host = new URL(targetUrl).hostname.replace(/^www\./, '');
      } else {
        host = u.hostname.replace(/^www\./, '');
      }
    } catch {
      throw new Error('无效的网页链接');
    }

    const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
      headers: { Accept: 'text/plain' },
    });
    if (!res.ok) throw new Error(`页面读取失败 (${res.status})`);
    const md = await res.text();
    const titleMatch = md.match(/^Title:\s*(.+)$/m);
    const title = titleMatch?.[1]?.trim() || host;
    const bodyMd = md.replace(/^Title:[\s\S]*?Markdown Content:\s*/i, '');
    const blocks = bodyMd
      .split(/\n{2,}/)
      .map((chunk) => chunk.replace(/!\[[^\]]*\]\([^)]+\)/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim())
      .filter((t) => t.length >= 16)
      .slice(0, 60)
      .map((t) => ({
        type: /^#{1,3}\s+/.test(t) ? 'heading' : 'paragraph',
        text: t.replace(/^#{1,3}\s+/, ''),
        textZh: t.replace(/^#{1,3}\s+/, ''),
      }));

    return {
      url: targetUrl,
      host,
      lang: /[\u4e00-\u9fff]{6,}/.test(title + (blocks[0]?.text || '')) ? 'zh' : 'en',
      title,
      titleZh: title,
      blocks,
      restricted: false,
      sourceMethod: 'jina',
      fetchedAt: Date.now(),
    };
  }

  return { ok: true };
}
