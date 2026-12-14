import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_SOURCES } from './sources.js';
import { classifyUrlAccess, extractHostname, parseCustomBlockedDomains } from './accessScreener.js';
import { analyzeArticle, clusterArticles, TOPIC_META } from './classifier.js';
import { polishExistingChinese } from './aiGlossary.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'yarc-news.db');

export const DEFAULT_SETTINGS = {
  refresh_interval_minutes: '10',
  auto_translate: 'true',
  proxy_mode: 'auto', // 'auto' | 'direct' | 'custom'
  proxy_url: '',
  llm_enabled: 'false',
  llm_provider_format: 'auto', // 'auto' | 'anthropic' | 'openai'
  llm_base_url: 'https://api.anthropic.com/v1',
  llm_api_key: '',
  llm_model: 'claude-opus-5.5',
  worker_url: '',
  display_lang: 'zh', // 'zh' | 'bilingual' | 'original'
  open_mode: 'reader', // 'reader' | 'google_translate' | 'original'
  hide_restricted: 'true',
  blocked_domains: '',
  max_article_days: '7',
};

let db;

export function initDb() {
  if (db) return db;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(DB_PATH);

  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'rss',
      url TEXT NOT NULL,
      site_url TEXT DEFAULT '',
      lang TEXT NOT NULL DEFAULT 'en',
      weight INTEGER NOT NULL DEFAULT 80,
      description TEXT DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      is_custom INTEGER NOT NULL DEFAULT 0,
      last_fetched_at INTEGER DEFAULT 0,
      last_status TEXT DEFAULT 'pending',
      last_error TEXT DEFAULT '',
      last_item_count INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      source_name TEXT NOT NULL,
      category TEXT NOT NULL,
      lang TEXT NOT NULL DEFAULT 'en',
      title TEXT NOT NULL,
      title_zh TEXT DEFAULT '',
      summary TEXT DEFAULT '',
      summary_zh TEXT DEFAULT '',
      ai_summary TEXT DEFAULT '',
      url TEXT NOT NULL UNIQUE,
      author TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      published_at INTEGER NOT NULL,
      fetched_at INTEGER NOT NULL,
      score INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      hot_score REAL NOT NULL DEFAULT 0,
      tags TEXT DEFAULT '[]',
      is_read INTEGER NOT NULL DEFAULT 0,
      is_bookmarked INTEGER NOT NULL DEFAULT 0,
      access_status TEXT NOT NULL DEFAULT 'ok',
      access_reason TEXT DEFAULT '',
      discussion_url TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_hot ON articles(hot_score DESC, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_source ON articles(source_id, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_articles_bookmarked ON articles(is_bookmarked, published_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS translation_cache (
      hash TEXT PRIMARY KEY,
      source_text TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS briefings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_key TEXT NOT NULL,
      content TEXT NOT NULL,
      model TEXT DEFAULT '',
      article_count INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS article_reader_cache (
      article_id TEXT PRIMARY KEY,
      title TEXT DEFAULT '',
      title_zh TEXT DEFAULT '',
      blocks_json TEXT NOT NULL,
      source_method TEXT DEFAULT 'direct',
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS github_trending (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT DEFAULT '',
      description_zh TEXT DEFAULT '',
      stars INTEGER NOT NULL DEFAULT 0,
      forks INTEGER NOT NULL DEFAULT 0,
      language TEXT DEFAULT '',
      topics_json TEXT DEFAULT '[]',
      created_at INTEGER DEFAULT 0,
      pushed_at INTEGER DEFAULT 0,
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS llm_leaderboard (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      short_name TEXT DEFAULT '',
      creator TEXT NOT NULL,
      creator_color TEXT DEFAULT '#64748b',
      is_open_weights INTEGER NOT NULL DEFAULT 0,
      is_reasoning INTEGER NOT NULL DEFAULT 0,
      deprecated INTEGER NOT NULL DEFAULT 0,
      context_window INTEGER DEFAULT 0,
      intelligence_index REAL,
      coding_score REAL,
      reasoning_score REAL,
      omniscience_score REAL,
      price_input REAL,
      price_output REAL,
      price_blended REAL,
      value_score REAL,
      output_speed REAL,
      ttft REAL,
      raw_scores_json TEXT DEFAULT '{}',
      updated_at INTEGER NOT NULL
    );
  `);

  ensureArticleColumns();
  seedDefaults();
  // Enforce strict 7-day retention policy
  updateSettings({ max_article_days: '7' });
  pruneOldArticles(7);
  // Purge any previously poisoned reasoning-budget error strings from ai_summary / briefings
  db.exec(`
    UPDATE articles
    SET ai_summary = ''
    WHERE ai_summary LIKE '%Output stopped because the token budget%'
       OR ai_summary LIKE '%finish_reason=length%'
       OR ai_summary LIKE '%Increase max_tokens%';
    DELETE FROM briefings
    WHERE content LIKE '%Output stopped because the token budget%'
       OR content LIKE '%finish_reason=length%';
  `);
  rescanArticlesAccess();
  backfillArticleClassification();
  polishStoredTranslations();
  return db;
}

export function polishStoredTranslations() {
  const database = getDb();
  const articles = database
    .prepare("SELECT id, title_zh, summary_zh FROM articles WHERE title_zh != '' OR summary_zh != ''")
    .all();
  const updArticle = database.prepare('UPDATE articles SET title_zh = ?, summary_zh = ? WHERE id = ?');
  for (const a of articles) {
    const t = a.title_zh ? polishExistingChinese(a.title_zh) : '';
    const s = a.summary_zh ? polishExistingChinese(a.summary_zh) : '';
    if (t !== a.title_zh || s !== a.summary_zh) {
      updArticle.run(t, s, a.id);
    }
  }

  const repos = database.prepare("SELECT id, description_zh FROM github_trending WHERE description_zh != ''").all();
  const updRepo = database.prepare('UPDATE github_trending SET description_zh = ? WHERE id = ?');
  for (const r of repos) {
    const d = polishExistingChinese(r.description_zh);
    if (d !== r.description_zh) updRepo.run(d, r.id);
  }

  const cached = database.prepare('SELECT hash, translated_text FROM translation_cache').all();
  const updCache = database.prepare('UPDATE translation_cache SET translated_text = ? WHERE hash = ?');
  for (const c of cached) {
    const p = polishExistingChinese(c.translated_text);
    if (p !== c.translated_text) updCache.run(p, c.hash);
  }

  // Also polish cached reader full-text blocks (e.g. fixing "少错" -> "LessWrong", "克劳德" -> "Claude")
  const readerRows = database.prepare('SELECT article_id, title_zh, blocks_json FROM article_reader_cache').all();
  const updReader = database.prepare('UPDATE article_reader_cache SET title_zh = ?, blocks_json = ? WHERE article_id = ?');
  for (const rr of readerRows) {
    try {
      const nextTitleZh = rr.title_zh ? polishExistingChinese(rr.title_zh) : '';
      const blocks = JSON.parse(rr.blocks_json || '[]');
      let changed = nextTitleZh !== rr.title_zh;
      const polishedBlocks = blocks.map((b) => {
        const nextTextZh = b.textZh ? polishExistingChinese(b.textZh) : b.textZh;
        if (nextTextZh !== b.textZh) changed = true;
        return { ...b, textZh: nextTextZh };
      });
      if (changed) {
        updReader.run(nextTitleZh, JSON.stringify(polishedBlocks), rr.article_id);
      }
    } catch {
      // ignore malformed JSON
    }
  }
}

function ensureArticleColumns() {
  const cols = db.prepare('PRAGMA table_info(articles)').all().map((c) => c.name);
  if (!cols.includes('access_status')) {
    db.exec("ALTER TABLE articles ADD COLUMN access_status TEXT NOT NULL DEFAULT 'ok'");
  }
  if (!cols.includes('access_reason')) {
    db.exec("ALTER TABLE articles ADD COLUMN access_reason TEXT DEFAULT ''");
  }
  if (!cols.includes('discussion_url')) {
    db.exec("ALTER TABLE articles ADD COLUMN discussion_url TEXT DEFAULT ''");
  }
  if (!cols.includes('topics')) {
    db.exec("ALTER TABLE articles ADD COLUMN topics TEXT DEFAULT '[]'");
  }
  if (!cols.includes('entities')) {
    db.exec("ALTER TABLE articles ADD COLUMN entities TEXT DEFAULT '[]'");
  }
  if (!cols.includes('signal_tier')) {
    db.exec("ALTER TABLE articles ADD COLUMN signal_tier TEXT NOT NULL DEFAULT 'B'");
  }
  if (!cols.includes('ai_relevance')) {
    db.exec('ALTER TABLE articles ADD COLUMN ai_relevance INTEGER NOT NULL DEFAULT 80');
  }
  if (!cols.includes('is_noise')) {
    db.exec('ALTER TABLE articles ADD COLUMN is_noise INTEGER NOT NULL DEFAULT 0');
  }
}

export function backfillArticleClassification() {
  const database = getDb();
  const rows = database
    .prepare('SELECT id, source_id, category, title, title_zh, summary, score, comments_count FROM articles')
    .all();
  const upd = database.prepare(
    'UPDATE articles SET topics = ?, entities = ?, signal_tier = ?, ai_relevance = ?, is_noise = ? WHERE id = ?'
  );
  for (const r of rows) {
    const meta = analyzeArticle(r);
    upd.run(
      JSON.stringify(meta.topics),
      JSON.stringify(meta.entities),
      meta.signalTier,
      meta.aiRelevance,
      meta.isNoise,
      r.id
    );
  }
}

export function rescanArticlesAccess() {
  const database = getDb();
  const settings = getSettings();
  const rows = database.prepare('SELECT id, url, access_status, access_reason FROM articles').all();
  const upd = database.prepare('UPDATE articles SET access_status = ?, access_reason = ? WHERE id = ?');

  for (const row of rows) {
    const check = classifyUrlAccess(row.url, settings.blocked_domains || '');
    if (check.status === 'restricted') {
      if (row.access_status !== 'restricted' || row.access_reason !== check.reason) {
        upd.run('restricted', check.reason, row.id);
      }
    } else if (row.access_reason === '已手动屏蔽该站点') {
      // Domain was unblocked by user
      upd.run('ok', '', row.id);
    }
  }
}

export function markArticleAccessStatus(id, status, reason = '') {
  getDb()
    .prepare('UPDATE articles SET access_status = ?, access_reason = ? WHERE id = ?')
    .run(status, reason, id);
  return getArticleById(id);
}

export function addBlockedDomain(rawDomainOrUrl) {
  const host = rawDomainOrUrl.includes('://')
    ? extractHostname(rawDomainOrUrl)
    : rawDomainOrUrl.trim().toLowerCase().replace(/^www\./, '').split('/')[0];
  if (!host) return getSettings();
  const settings = getSettings();
  const existing = parseCustomBlockedDomains(settings.blocked_domains || '');
  if (!existing.includes(host)) {
    existing.push(host);
  }
  const updated = updateSettings({ blocked_domains: existing.join('\n') });
  rescanArticlesAccess();
  return { domain: host, settings: updated };
}

function seedDefaults() {
  const insertSource = db.prepare(`
    INSERT INTO sources
      (id, name, category, type, url, site_url, lang, weight, description, enabled, is_custom)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
    ON CONFLICT(id) DO UPDATE SET
      type = excluded.type,
      url = excluded.url,
      site_url = excluded.site_url,
      description = excluded.description
    WHERE is_custom = 0
  `);

  for (const s of DEFAULT_SOURCES) {
    insertSource.run(
      s.id,
      s.name,
      s.category,
      s.type,
      s.url,
      s.siteUrl || '',
      s.lang,
      s.weight,
      s.description || '',
      s.enabled ?? 1
    );
  }

  const insertSetting = db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(k, String(v));
  }
}

export function getDb() {
  return initDb();
}

export function getSettings() {
  const rows = getDb().prepare('SELECT key, value FROM settings').all();
  const map = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function updateSettings(partial) {
  const upsert = getDb().prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  );
  for (const [k, v] of Object.entries(partial)) {
    if (v === undefined) continue;
    upsert.run(k, String(v));
  }
  return getSettings();
}

export function listSources() {
  return getDb()
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM articles a WHERE a.source_id = s.id) AS total_articles
       FROM sources s
       ORDER BY s.is_custom DESC, s.weight DESC, s.name ASC`
    )
    .all();
}

export function getEnabledSources() {
  return getDb().prepare('SELECT * FROM sources WHERE enabled = 1 ORDER BY weight DESC').all();
}

export function addCustomSource({ name, category, url, lang = 'en', description = '' }) {
  const cleanUrl = url.trim();
  const id = 'custom-' + crypto.createHash('md5').update(cleanUrl).digest('hex').slice(0, 10);
  let siteUrl = '';
  try {
    siteUrl = new URL(cleanUrl).origin;
  } catch {
    siteUrl = cleanUrl;
  }

  getDb()
    .prepare(
      `INSERT OR REPLACE INTO sources
        (id, name, category, type, url, site_url, lang, weight, description, enabled, is_custom, last_status)
       VALUES (?, ?, ?, 'rss', ?, ?, ?, 85, ?, 1, 1, 'pending')`
    )
    .run(id, name.trim(), category || 'media', cleanUrl, siteUrl, lang, description.trim());

  return getDb().prepare('SELECT * FROM sources WHERE id = ?').get(id);
}

export function updateSource(id, fields) {
  const allowed = ['enabled', 'name', 'category', 'url', 'lang', 'description'];
  const sets = [];
  const params = [];
  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      params.push(key === 'enabled' ? (fields[key] ? 1 : 0) : fields[key]);
    }
  }
  if (!sets.length) return null;
  params.push(id);
  getDb().prepare(`UPDATE sources SET ${sets.join(', ')} WHERE id = ?`).run(...params);
  return getDb().prepare('SELECT * FROM sources WHERE id = ?').get(id);
}

export function deleteCustomSource(id) {
  const source = getDb().prepare('SELECT is_custom FROM sources WHERE id = ?').get(id);
  if (!source) return false;
  if (!source.is_custom) {
    throw new Error('内置信源不可删除，可以关闭停用');
  }
  getDb().prepare('DELETE FROM articles WHERE source_id = ?').run(id);
  getDb().prepare('DELETE FROM sources WHERE id = ?').run(id);
  return true;
}

export function updateSourceSyncStatus(id, { status, error = '', itemCount = 0 }) {
  getDb()
    .prepare(
      `UPDATE sources
       SET last_fetched_at = ?, last_status = ?, last_error = ?, last_item_count = ?
       WHERE id = ?`
    )
    .run(Date.now(), status, error.slice(0, 300), itemCount, id);
}

export function makeArticleId(url) {
  return crypto.createHash('sha256').update(url).digest('hex').slice(0, 20);
}

export function computeHotScore({ weight = 80, score = 0, commentsCount = 0, publishedAt }) {
  const ageHours = Math.max(0.5, (Date.now() - publishedAt) / 3_600_000);
  const engagement = Math.log10(1 + Math.max(0, score) * 2 + Math.max(0, commentsCount) * 3) * 38;
  const base = weight * 0.65 + engagement;
  const decay = Math.pow(ageHours + 4, 0.72);
  return Number(((base / decay) * 10).toFixed(2));
}

export function upsertArticles(items) {
  if (!items.length) return { inserted: 0, updated: 0 };
  const database = getDb();
  const findExisting = database.prepare('SELECT id, title_zh, summary_zh, score FROM articles WHERE url = ?');
  const insertStmt = database.prepare(`
    INSERT INTO articles
      (id, source_id, source_name, category, lang, title, title_zh, summary, summary_zh,
       url, author, image_url, published_at, fetched_at, score, comments_count, hot_score, tags,
       access_status, access_reason, discussion_url, topics, entities, signal_tier, ai_relevance, is_noise)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateEngagementStmt = database.prepare(`
    UPDATE articles
    SET score = ?, comments_count = ?, hot_score = ?, fetched_at = ?,
        discussion_url = CASE WHEN ? != '' THEN ? ELSE discussion_url END,
        signal_tier = ?
    WHERE id = ?
  `);

  let inserted = 0;
  let updated = 0;
  const now = Date.now();
  const settings = getSettings();

  for (const item of items) {
    if (!item.url || !item.title) continue;
    const existing = findExisting.get(item.url);
    const hotScore = computeHotScore({
      weight: item.weight,
      score: item.score || 0,
      commentsCount: item.commentsCount || 0,
      publishedAt: item.publishedAt,
    });
    const meta = analyzeArticle(item);

    if (existing) {
      updateEngagementStmt.run(
        Math.max(existing.score || 0, item.score || 0),
        item.commentsCount || 0,
        hotScore,
        now,
        item.discussionUrl || '',
        item.discussionUrl || '',
        meta.signalTier,
        existing.id
      );
      updated++;
    } else {
      const id = makeArticleId(item.url);
      const access = classifyUrlAccess(item.url, settings.blocked_domains || '');
      try {
        insertStmt.run(
          id,
          item.sourceId,
          item.sourceName,
          item.category,
          item.lang || 'en',
          item.title,
          item.lang === 'zh' ? item.title : item.titleZh || '',
          item.summary || '',
          item.lang === 'zh' ? item.summary || '' : item.summaryZh || '',
          item.url,
          item.author || '',
          item.imageUrl || '',
          item.publishedAt,
          now,
          item.score || 0,
          item.commentsCount || 0,
          hotScore,
          JSON.stringify(item.tags || []),
          access.status,
          access.reason,
          item.discussionUrl || '',
          JSON.stringify(meta.topics),
          JSON.stringify(meta.entities),
          meta.signalTier,
          meta.aiRelevance,
          meta.isNoise
        );
        inserted++;
      } catch {
        // Ignore duplicate key race
      }
    }
  }

  return { inserted, updated };
}

export function refreshAllHotScores() {
  const database = getDb();
  const rows = database
    .prepare(
      `SELECT a.id, a.score, a.comments_count, a.published_at, COALESCE(s.weight, 80) AS weight
       FROM articles a
       LEFT JOIN sources s ON s.id = a.source_id
       WHERE a.published_at >= ?`
    )
    .all(Date.now() - 14 * 86_400_000);

  const upd = database.prepare('UPDATE articles SET hot_score = ? WHERE id = ?');
  for (const r of rows) {
    const hs = computeHotScore({
      weight: r.weight,
      score: r.score,
      commentsCount: r.comments_count,
      publishedAt: r.published_at,
    });
    upd.run(hs, r.id);
  }
}

export function pruneOldArticles(maxDays = 7) {
  const days = Math.min(7, Math.max(1, Number(maxDays || 7)));
  const cutoff = Date.now() - days * 86_400_000;
  const database = getDb();

  // Discard all articles older than 7 days (except user bookmarks)
  const delArticles = database
    .prepare('DELETE FROM articles WHERE published_at < ? AND is_bookmarked = 0')
    .run(cutoff);

  // Purge stale reader caches, translation caches, and old briefings > 7 days
  database
    .prepare(
      'DELETE FROM article_reader_cache WHERE fetched_at < ? OR article_id NOT IN (SELECT id FROM articles)'
    )
    .run(cutoff);
  database.prepare('DELETE FROM translation_cache WHERE created_at < ?').run(cutoff);
  database.prepare('DELETE FROM briefings WHERE created_at < ?').run(cutoff);

  return { deletedArticles: delArticles?.changes || 0 };
}

export function queryArticles({
  category = 'all',
  topic = 'all',
  entity = '',
  sourceId = '',
  search = '',
  timeRange = '7d',
  sort = 'latest',
  minSignal = 'all',
  onlyBookmarked = false,
  onlyUnread = false,
  hideRestricted = true,
  hideNoise = true,
  cluster = true,
  limit = 40,
  offset = 0,
} = {}) {
  const where = [];
  const params = [];

  if (hideRestricted && !onlyBookmarked) {
    where.push("access_status != 'restricted'");
  }
  if (hideNoise && !onlyBookmarked && !search) {
    where.push('is_noise = 0');
  }

  if (category && category !== 'all') {
    where.push('category = ?');
    params.push(category);
  }
  if (topic && topic !== 'all') {
    where.push('topics LIKE ?');
    params.push(`%"${topic}"%`);
  }
  if (entity && entity.trim()) {
    where.push('entities LIKE ?');
    params.push(`%"${entity.trim()}"%`);
  }
  if (minSignal === 'high') {
    where.push("signal_tier IN ('S', 'A')");
  }
  if (sourceId) {
    where.push('source_id = ?');
    params.push(sourceId);
  }
  if (onlyBookmarked) {
    where.push('is_bookmarked = 1');
  }
  if (onlyUnread) {
    where.push('is_read = 0');
  }

  const now = Date.now();
  if (timeRange === '24h') {
    where.push('published_at >= ?');
    params.push(now - 24 * 3_600_000);
  } else if (timeRange === '3d') {
    where.push('published_at >= ?');
    params.push(now - 3 * 86_400_000);
  } else if (timeRange === '7d') {
    where.push('published_at >= ?');
    params.push(now - 7 * 86_400_000);
  }

  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    where.push('(title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ? OR source_name LIKE ? OR entities LIKE ?)');
    params.push(q, q, q, q, q, q);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const orderSql =
    sort === 'hot'
      ? "ORDER BY CASE signal_tier WHEN 'S' THEN 3 WHEN 'A' THEN 2 ELSE 1 END DESC, hot_score DESC, published_at DESC"
      : 'ORDER BY published_at DESC, hot_score DESC';

  const database = getDb();

  if (cluster && !onlyBookmarked) {
    const rawRows = database
      .prepare(`SELECT * FROM articles ${whereSql} ${orderSql} LIMIT 260`)
      .all(...params)
      .map(formatArticleRow);
    const clustered = clusterArticles(rawRows);
    const sortedClusters =
      sort === 'hot'
        ? clustered.sort((a, b) => {
            const tierRank = (t) => (t === 'S' ? 3 : t === 'A' ? 2 : 1);
            const diff = tierRank(b.signalTier) - tierRank(a.signalTier);
            if (diff !== 0) return diff;
            return (b.hotScore || 0) - (a.hotScore || 0);
          })
        : clustered.sort((a, b) => (b.latestClusterAt || b.publishedAt) - (a.latestClusterAt || a.publishedAt));

    return {
      total: sortedClusters.length,
      rawTotal: rawRows.length,
      mergedCount: Math.max(0, rawRows.length - sortedClusters.length),
      items: sortedClusters.slice(offset, offset + limit),
    };
  }

  const totalRow = database.prepare(`SELECT COUNT(*) AS cnt FROM articles ${whereSql}`).get(...params);
  const rows = database
    .prepare(`SELECT * FROM articles ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  return {
    total: totalRow?.cnt || 0,
    rawTotal: totalRow?.cnt || 0,
    mergedCount: 0,
    items: rows.map((r) => ({ ...formatArticleRow(r), related: [] })),
  };
}

export function getArticleById(id) {
  const row = getDb().prepare('SELECT * FROM articles WHERE id = ?').get(id);
  return row ? formatArticleRow(row) : null;
}

export function formatArticleRow(row) {
  let tags = [];
  let topics = [];
  let entities = [];
  try {
    tags = JSON.parse(row.tags || '[]');
  } catch {
    tags = [];
  }
  try {
    topics = JSON.parse(row.topics || '[]');
  } catch {
    topics = [];
  }
  try {
    entities = JSON.parse(row.entities || '[]');
  } catch {
    entities = [];
  }
  return {
    id: row.id,
    sourceId: row.source_id,
    sourceName: row.source_name,
    category: row.category,
    lang: row.lang,
    title: row.title,
    titleZh: row.title_zh || '',
    summary: row.summary || '',
    summaryZh: row.summary_zh || '',
    aiSummary: row.ai_summary || '',
    url: row.url,
    author: row.author || '',
    imageUrl: row.image_url || '',
    publishedAt: row.published_at,
    fetchedAt: row.fetched_at,
    score: row.score || 0,
    commentsCount: row.comments_count || 0,
    hotScore: row.hot_score || 0,
    tags,
    topics,
    entities,
    signalTier: row.signal_tier || 'B',
    aiRelevance: row.ai_relevance ?? 80,
    isNoise: Boolean(row.is_noise),
    isRead: Boolean(row.is_read),
    isBookmarked: Boolean(row.is_bookmarked),
    accessStatus: row.access_status || 'ok',
    accessReason: row.access_reason || '',
    discussionUrl: row.discussion_url || '',
    domain: extractHostname(row.url),
  };
}

export function setArticleRead(id, isRead) {
  getDb().prepare('UPDATE articles SET is_read = ? WHERE id = ?').run(isRead ? 1 : 0, id);
  return getArticleById(id);
}

export function setArticleBookmark(id, isBookmarked) {
  getDb().prepare('UPDATE articles SET is_bookmarked = ? WHERE id = ?').run(isBookmarked ? 1 : 0, id);
  return getArticleById(id);
}

export function markAllRead(category = 'all') {
  if (category && category !== 'all') {
    getDb().prepare('UPDATE articles SET is_read = 1 WHERE category = ?').run(category);
  } else {
    getDb().prepare('UPDATE articles SET is_read = 1').run();
  }
}

export function updateArticleTranslation(id, { titleZh, summaryZh }) {
  if (titleZh !== undefined && summaryZh !== undefined) {
    getDb().prepare('UPDATE articles SET title_zh = ?, summary_zh = ? WHERE id = ?').run(titleZh, summaryZh, id);
  } else if (titleZh !== undefined) {
    getDb().prepare('UPDATE articles SET title_zh = ? WHERE id = ?').run(titleZh, id);
  } else if (summaryZh !== undefined) {
    getDb().prepare('UPDATE articles SET summary_zh = ? WHERE id = ?').run(summaryZh, id);
  }
  return getArticleById(id);
}

export function updateArticleAiSummary(id, aiSummary) {
  getDb().prepare('UPDATE articles SET ai_summary = ? WHERE id = ?').run(aiSummary, id);
  return getArticleById(id);
}

export function getUntranslatedArticles(limit = 30) {
  return getDb()
    .prepare(
      `SELECT id, title, summary, title_zh, summary_zh
       FROM articles
       WHERE lang = 'en' AND (title_zh = '' OR title_zh IS NULL)
       ORDER BY published_at DESC
       LIMIT ?`
    )
    .all(limit);
}

export function getCachedTranslation(text) {
  const hash = crypto.createHash('sha256').update(text).digest('hex');
  const row = getDb().prepare('SELECT translated_text FROM translation_cache WHERE hash = ?').get(hash);
  return row ? row.translated_text : null;
}

export function saveCachedTranslation(text, translated) {
  const hash = crypto.createHash('sha256').update(text).digest('hex');
  getDb()
    .prepare(
      `INSERT OR REPLACE INTO translation_cache (hash, source_text, translated_text, created_at)
       VALUES (?, ?, ?, ?)`
    )
    .run(hash, text, translated, Date.now());
}

export function getStats() {
  const database = getDb();
  const settings = getSettings();
  const hideRestricted = settings.hide_restricted !== 'false';
  const accessClause = hideRestricted ? "access_status != 'restricted' AND is_noise = 0" : 'is_noise = 0';

  const now = Date.now();
  const last24h = now - 24 * 3_600_000;
  const total = database.prepare(`SELECT COUNT(*) AS cnt FROM articles WHERE ${accessClause}`).get()?.cnt || 0;
  const restrictedCount = database.prepare("SELECT COUNT(*) AS cnt FROM articles WHERE access_status = 'restricted'").get()?.cnt || 0;
  const noiseCount = database.prepare('SELECT COUNT(*) AS cnt FROM articles WHERE is_noise = 1').get()?.cnt || 0;
  const todayCount = database.prepare(`SELECT COUNT(*) AS cnt FROM articles WHERE ${accessClause} AND published_at >= ?`).get(last24h)?.cnt || 0;
  const unreadCount = database.prepare(`SELECT COUNT(*) AS cnt FROM articles WHERE ${accessClause} AND is_read = 0`).get()?.cnt || 0;
  const bookmarkedCount = database.prepare('SELECT COUNT(*) AS cnt FROM articles WHERE is_bookmarked = 1').get()?.cnt || 0;

  const byCategoryRows = database
    .prepare(`SELECT category, COUNT(*) AS cnt, SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS unread FROM articles WHERE ${accessClause} GROUP BY category`)
    .all();

  const byCategory = {};
  for (const r of byCategoryRows) {
    byCategory[r.category] = { total: r.cnt, unread: r.unread || 0 };
  }

  const sourcesStats = database
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled,
        SUM(CASE WHEN enabled = 1 AND last_status = 'ok' THEN 1 ELSE 0 END) AS healthy,
        MAX(last_fetched_at) AS lastSyncAt
       FROM sources`
    )
    .get();

  return {
    total,
    restrictedCount,
    noiseCount,
    todayCount,
    unreadCount,
    bookmarkedCount,
    byCategory,
    sources: {
      total: sourcesStats?.total || 0,
      enabled: sourcesStats?.enabled || 0,
      healthy: sourcesStats?.healthy || 0,
      lastSyncAt: sourcesStats?.lastSyncAt || 0,
    },
  };
}

export function getLatestBriefing() {
  return (
    getDb()
      .prepare('SELECT * FROM briefings ORDER BY created_at DESC LIMIT 1')
      .get() || null
  );
}

export function saveBriefing({ dateKey, content, model, articleCount }) {
  getDb()
    .prepare('INSERT INTO briefings (date_key, content, model, article_count, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(dateKey, content, model || '', articleCount || 0, Date.now());
  return getLatestBriefing();
}

export function getCockpitData() {
  const database = getDb();
  const settings = getSettings();
  const accessClause =
    settings.hide_restricted !== 'false'
      ? "access_status != 'restricted' AND is_noise = 0"
      : 'is_noise = 0';

  const since72h = Date.now() - 72 * 3_600_000;
  const since7d = Date.now() - 7 * 86_400_000;

  // Fetch recent high-signal pool and cluster for Top Headlines
  const recentPool = database
    .prepare(
      `SELECT * FROM articles
       WHERE ${accessClause} AND published_at >= ?
       ORDER BY CASE signal_tier WHEN 'S' THEN 3 WHEN 'A' THEN 2 ELSE 1 END DESC, hot_score DESC, published_at DESC
       LIMIT 140`
    )
    .all(since72h)
    .map(formatArticleRow);

  const clusteredPool = clusterArticles(recentPool);
  const headlines = clusteredPool
    .sort((a, b) => {
      const tierVal = (x) => (x.signalTier === 'S' ? 3 : x.signalTier === 'A' ? 2 : 1);
      const tDiff = tierVal(b) - tierVal(a);
      if (tDiff !== 0) return tDiff;
      const relBoostA = (a.related?.length || 0) * 18;
      const relBoostB = (b.related?.length || 0) * 18;
      return (b.hotScore || 0) + relBoostB - ((a.hotScore || 0) + relBoostA);
    })
    .slice(0, 5);

  // Trending entities over last 7 days
  const weekRows = database
    .prepare(`SELECT topics, entities FROM articles WHERE ${accessClause} AND published_at >= ?`)
    .all(since7d);

  const entityCounts = {};
  const topicCounts = {};
  for (const t of TOPIC_META) topicCounts[t.id] = 0;

  for (const row of weekRows) {
    try {
      for (const e of JSON.parse(row.entities || '[]')) {
        entityCounts[e] = (entityCounts[e] || 0) + 1;
      }
    } catch {
      // ignore
    }
    try {
      for (const t of JSON.parse(row.topics || '[]')) {
        topicCounts[t] = (topicCounts[t] || 0) + 1;
      }
    } catch {
      // ignore
    }
  }

  const trendingEntities = Object.entries(entityCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, count]) => ({ name, count }));

  // Top papers
  const topPapers = database
    .prepare(
      `SELECT * FROM articles
       WHERE ${accessClause} AND category = 'papers' AND published_at >= ?
       ORDER BY score DESC, hot_score DESC
       LIMIT 6`
    )
    .all(since7d)
    .map(formatArticleRow);

  return {
    headlines,
    trendingEntities,
    topicCounts,
    topPapers,
    latestBriefing: getLatestBriefing(),
  };
}
