import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import {
  addBlockedDomain,
  addCustomSource,
  deleteCustomSource,
  getArticleById,
  getCockpitData,
  getSettings,
  getStats,
  initDb,
  listSources,
  markAllRead,
  queryArticles,
  rescanArticlesAccess,
  setArticleBookmark,
  setArticleRead,
  updateSettings,
  updateSource,
} from './db.js';
import { CATEGORIES } from './sources.js';
import { TOPIC_META } from './classifier.js';
import { getGithubRepoReader, getGithubTrendingList } from './githubTrending.js';
import {
  getLeaderboardMiniSummary,
  queryLeaderboard,
  syncLlmLeaderboard,
} from './leaderboard.js';
import { buildStructuredBriefing } from './briefingEngine.js';
import {
  addSseClient,
  getSyncState,
  scheduleNextSync,
  startScheduler,
  triggerSync,
} from './scheduler.js';
import {
  generateArticleAiSummary,
  generateDailyAiBriefing,
  testLlmConnection,
  translateSingleArticle,
} from './translator.js';
import { getTranslatedArticleReader, readExternalUrl } from './reader.js';
import {
  interpretArticleSignal,
  interpretArticleSignalWithReader,
} from './signalInterpreter.js';
import { clearProxyCache, detectWindowsSystemProxy, resolveProxyUrl, smartFetch } from './httpClient.js';

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(DIST_DIR)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html><body style="font-family:sans-serif;padding:40px">
      <h2>YARC-News 后端已启动</h2>
      <p>前端尚未构建，请运行 <code>npm run build</code> 或在开发模式下访问 Vite 端口。</p>
    </body></html>`);
    return;
  }

  let safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  if (safePath === '/' || safePath === '\\' || safePath === '') {
    safePath = 'index.html';
  }
  let filePath = path.join(DIST_DIR, safePath);
  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  fs.createReadStream(filePath).pipe(res);
}

async function handleApi(req, res, url) {
  const { pathname, searchParams } = url;
  const method = req.method || 'GET';

  // Health & bootstrap
  if (method === 'GET' && pathname === '/api/health') {
    return sendJson(res, 200, {
      ok: true,
      port: PORT,
      sync: getSyncState(),
      stats: getStats(),
    });
  }

  if (method === 'GET' && pathname === '/api/bootstrap') {
    const settings = getSettings();
    return sendJson(res, 200, {
      categories: CATEGORIES,
      topics: TOPIC_META,
      stats: getStats(),
      sync: getSyncState(),
      settings: {
        ...settings,
        llm_api_key_set: Boolean(settings.llm_api_key),
        llm_api_key: settings.llm_api_key ? '••••••••' : '',
        detected_system_proxy: detectWindowsSystemProxy() || '',
        active_proxy: resolveProxyUrl(settings) || '',
      },
    });
  }

  // SSE stream
  if (method === 'GET' && pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ sync: getSyncState(), stats: getStats() })}\n\n`);
    addSseClient(res);
    return;
  }

  // Articles query
  if (method === 'GET' && pathname === '/api/articles') {
    const settings = getSettings();
    const hideRestrictedParam = searchParams.get('hideRestricted');
    const hideRestricted =
      hideRestrictedParam !== null
        ? hideRestrictedParam !== '0'
        : settings.hide_restricted !== 'false';

    const data = queryArticles({
      category: searchParams.get('category') || 'all',
      topic: searchParams.get('topic') || 'all',
      entity: searchParams.get('entity') || '',
      sourceId: searchParams.get('sourceId') || '',
      search: searchParams.get('search') || '',
      timeRange: searchParams.get('timeRange') || '7d',
      sort: searchParams.get('sort') || 'latest',
      minSignal: searchParams.get('minSignal') || 'all',
      onlyBookmarked: searchParams.get('bookmarked') === '1',
      onlyUnread: searchParams.get('unread') === '1',
      hideRestricted,
      hideNoise: searchParams.get('hideNoise') !== '0',
      cluster: searchParams.get('cluster') !== '0',
      limit: Math.min(100, Math.max(1, Number(searchParams.get('limit') || 40))),
      offset: Math.max(0, Number(searchParams.get('offset') || 0)),
    });
    return sendJson(res, 200, data);
  }

  // Block a domain (one-click screening)
  if (method === 'POST' && pathname === '/api/domains/block') {
    const body = await readJsonBody(req);
    if (!body.domain) return sendJson(res, 400, { error: '请提供需要屏蔽的域名' });
    const result = addBlockedDomain(body.domain);
    return sendJson(res, 200, {
      ok: true,
      domain: result.domain,
      stats: getStats(),
      settings: {
        ...result.settings,
        llm_api_key_set: Boolean(result.settings.llm_api_key),
        llm_api_key: result.settings.llm_api_key ? '••••••••' : '',
        detected_system_proxy: detectWindowsSystemProxy() || '',
        active_proxy: resolveProxyUrl(result.settings) || '',
      },
    });
  }

  if (method === 'POST' && pathname === '/api/articles/mark-all-read') {
    const body = await readJsonBody(req);
    markAllRead(body.category || 'all');
    return sendJson(res, 200, { ok: true, stats: getStats() });
  }

  // Article actions: /api/articles/:id/(read|bookmark|translate|ai-summary|reader|interpret)
  const articleActionMatch = pathname.match(/^\/api\/articles\/([^/]+)\/(read|bookmark|translate|ai-summary|reader|interpret)$/);
  if (articleActionMatch) {
    const [, id, action] = articleActionMatch;
    const article = getArticleById(id);
    if (!article) return sendJson(res, 404, { error: '文章不存在' });

    if (method === 'GET' && action === 'reader') {
      const force = searchParams.get('refresh') === '1';
      const reader = await getTranslatedArticleReader(article, { forceRefresh: force });
      let interpretation = null;
      if (!reader.restricted) {
        interpretation = await interpretArticleSignalWithReader(article, reader, { forceLlm: false });
      }
      return sendJson(res, 200, {
        article: getArticleById(id),
        reader: { ...reader, interpretation },
      });
    }
    if (method === 'POST' && action === 'interpret') {
      const body = await readJsonBody(req);
      const interpretation = await interpretArticleSignal(article, { forceLlm: Boolean(body.force) });
      return sendJson(res, 200, { article: getArticleById(id), interpretation });
    }

    if (method === 'POST' && action === 'read') {
      const body = await readJsonBody(req);
      const updated = setArticleRead(id, body.isRead !== undefined ? Boolean(body.isRead) : true);
      return sendJson(res, 200, { article: updated, stats: getStats() });
    }
    if (method === 'POST' && action === 'bookmark') {
      const body = await readJsonBody(req);
      const updated = setArticleBookmark(
        id,
        body.isBookmarked !== undefined ? Boolean(body.isBookmarked) : !article.isBookmarked
      );
      return sendJson(res, 200, { article: updated, stats: getStats() });
    }
    if (method === 'POST' && action === 'translate') {
      const updated = await translateSingleArticle(article);
      return sendJson(res, 200, { article: updated });
    }
    if (method === 'POST' && action === 'ai-summary') {
      const updated = await generateArticleAiSummary(article);
      return sendJson(res, 200, { article: updated });
    }
  }

  // AI Intelligence Cockpit data (headlines, entity radar, GitHub trending, papers, mini leaderboard, briefing)
  if (method === 'GET' && (pathname === '/api/cockpit' || pathname === '/api/pulse')) {
    return sendJson(res, 200, {
      ...getCockpitData(),
      githubTrending: getGithubTrendingList(10),
      leaderboardMini: getLeaderboardMiniSummary(),
    });
  }

  // In-app GitHub Repo Chinese README Reader
  if (method === 'GET' && pathname === '/api/github/reader') {
    const repoName = searchParams.get('repo') || '';
    const data = await getGithubRepoReader(repoName);
    return sendJson(res, 200, data);
  }

  // Full Global LLM Leaderboard API
  if (method === 'GET' && pathname === '/api/leaderboard') {
    const data = queryLeaderboard({
      dimension: searchParams.get('dimension') || 'intelligence',
      license: searchParams.get('license') || 'all',
      creator: searchParams.get('creator') || '',
      search: searchParams.get('search') || '',
      dedupe: searchParams.get('dedupe') !== '0',
      limit: Math.min(200, Math.max(10, Number(searchParams.get('limit') || 80))),
    });
    return sendJson(res, 200, data);
  }

  if (method === 'POST' && pathname === '/api/leaderboard/sync') {
    const result = await syncLlmLeaderboard();
    return sendJson(res, 200, { ok: true, ...result });
  }

  // Structured Auto-Generated Daily Briefing (Zero-config + optional LLM synthesis)
  if (method === 'GET' && pathname === '/api/briefing') {
    const hours = Math.min(72, Math.max(12, Number(searchParams.get('hours') || 24)));
    const briefing = await buildStructuredBriefing({ windowHours: hours, ensureTranslation: true });
    return sendJson(res, 200, briefing);
  }

  if (method === 'POST' && pathname === '/api/briefing/generate') {
    const briefing = await generateDailyAiBriefing();
    return sendJson(res, 200, { briefing });
  }

  // In-app Built-In Browser Reader for any external URL
  if (method === 'GET' && pathname === '/api/browser/read') {
    const targetUrl = searchParams.get('url') || '';
    if (!targetUrl) return sendJson(res, 400, { error: '请提供目标网页链接' });
    const translate = searchParams.get('translate') !== '0';
    const forceRefresh = searchParams.get('refresh') === '1';
    const data = await readExternalUrl(targetUrl, { translate, forceRefresh });
    return sendJson(res, 200, data);
  }

  // Sync control
  if (method === 'GET' && pathname === '/api/sync') {
    return sendJson(res, 200, getSyncState());
  }

  if (method === 'POST' && pathname === '/api/sync') {
    const state = getSyncState();
    if (state.syncInProgress) {
      return sendJson(res, 202, { started: false, alreadyRunning: true, sync: state });
    }
    // Kick off in background and return immediately so UI receives SSE updates
    triggerSync({ reason: 'manual' }).catch((err) => {
      console.error('[API] Manual sync error:', err?.message);
    });
    return sendJson(res, 202, { started: true });
  }

  // Sources CRUD
  if (method === 'GET' && pathname === '/api/sources') {
    return sendJson(res, 200, { sources: listSources() });
  }

  if (method === 'POST' && pathname === '/api/sources') {
    const body = await readJsonBody(req);
    if (!body.name || !body.url) {
      return sendJson(res, 400, { error: '请填写信源名称和 RSS 链接' });
    }
    const source = addCustomSource(body);
    return sendJson(res, 201, { source });
  }

  const sourceMatch = pathname.match(/^\/api\/sources\/([^/]+)$/);
  if (sourceMatch) {
    const sourceId = decodeURIComponent(sourceMatch[1]);
    if (method === 'PATCH') {
      const body = await readJsonBody(req);
      const updated = updateSource(sourceId, body);
      if (!updated) return sendJson(res, 404, { error: '信源不存在' });
      return sendJson(res, 200, { source: updated });
    }
    if (method === 'DELETE') {
      deleteCustomSource(sourceId);
      return sendJson(res, 200, { ok: true });
    }
  }

  // Settings
  if (method === 'GET' && pathname === '/api/settings') {
    const settings = getSettings();
    return sendJson(res, 200, {
      ...settings,
      llm_api_key_set: Boolean(settings.llm_api_key),
      llm_api_key: settings.llm_api_key ? '••••••••' : '',
      detected_system_proxy: detectWindowsSystemProxy() || '',
      active_proxy: resolveProxyUrl(settings) || '',
    });
  }

  if (method === 'PUT' && pathname === '/api/settings') {
    const body = await readJsonBody(req);
    const toSave = { ...body };
    // Never overwrite real API key with masked placeholder
    if (toSave.llm_api_key === '••••••••') {
      delete toSave.llm_api_key;
    }
    delete toSave.llm_api_key_set;
    delete toSave.detected_system_proxy;
    delete toSave.active_proxy;

    const updated = updateSettings(toSave);
    clearProxyCache();
    if (body.blocked_domains !== undefined || body.hide_restricted !== undefined) {
      rescanArticlesAccess();
    }
    if (body.refresh_interval_minutes !== undefined) {
      scheduleNextSync();
    }

    return sendJson(res, 200, {
      ...updated,
      llm_api_key_set: Boolean(updated.llm_api_key),
      llm_api_key: updated.llm_api_key ? '••••••••' : '',
      detected_system_proxy: detectWindowsSystemProxy() || '',
      active_proxy: resolveProxyUrl(updated) || '',
    });
  }

  if (method === 'POST' && pathname === '/api/settings/test-proxy') {
    const body = await readJsonBody(req);
    const current = getSettings();
    const testSettings = {
      ...current,
      proxy_mode: body.proxy_mode ?? current.proxy_mode,
      proxy_url: body.proxy_url ?? current.proxy_url,
    };
    clearProxyCache();
    const activeProxy = resolveProxyUrl(testSettings);
    const started = Date.now();
    const r = await smartFetch(
      'https://huggingface.co/api/daily_papers?limit=1',
      { timeoutMs: 10_000, noDirectFallback: true },
      testSettings
    );
    return sendJson(res, 200, {
      ok: r.ok,
      status: r.status,
      latencyMs: Date.now() - started,
      activeProxy: activeProxy || '直连（无代理）',
    });
  }

  if (method === 'POST' && pathname === '/api/settings/test-llm') {
    const body = await readJsonBody(req);
    const current = getSettings();
    const merged = {
      ...current,
      llm_provider_format: body.llm_provider_format ?? current.llm_provider_format,
      llm_base_url: body.llm_base_url ?? current.llm_base_url,
      llm_model: body.llm_model ?? current.llm_model,
      llm_api_key:
        body.llm_api_key && body.llm_api_key !== '••••••••'
          ? body.llm_api_key
          : current.llm_api_key,
    };
    const reply = await testLlmConnection(merged);
    return sendJson(res, 200, { ok: true, reply });
  }

  return sendJson(res, 404, { error: 'API 路径不存在' });
}

initDb();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url.pathname);
    }
  } catch (err) {
    console.error('[Server Error]', err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: err?.message || '服务器内部错误' });
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n🚀 YARC-News 全球 AI 情报雷达已运行: http://localhost:${PORT}`);
  console.log(`   系统代理检测: ${detectWindowsSystemProxy() || '未检测到（直连）'}`);
  startScheduler();
});
