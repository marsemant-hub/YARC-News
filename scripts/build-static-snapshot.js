import fs from 'node:fs';
import path from 'node:path';
import {
  getCockpitData,
  getSettings,
  getStats,
  initDb,
  listSources,
  queryArticles,
  updateSettings,
} from '../server/db.js';
import { CATEGORIES } from '../server/sources.js';
import { TOPIC_META } from '../server/classifier.js';
import { syncAllSources } from '../server/fetcher.js';
import { syncGithubTrendingAi, getGithubTrendingList, getGithubRepoReader } from '../server/githubTrending.js';
import {
  getLeaderboardLastUpdated,
  getLeaderboardMiniSummary,
  queryLeaderboard,
  syncLlmLeaderboard,
} from '../server/leaderboard.js';
import { buildStructuredBriefing } from '../server/briefingEngine.js';
import { translateUntranslatedBatch, generateDailyAiBriefing } from '../server/translator.js';
import { getTranslatedArticleReader } from '../server/reader.js';
import { interpretArticleSignalWithReader } from '../server/signalInterpreter.js';

const SKIP_SYNC = process.argv.includes('--skip-sync');
const OUT_DIR = path.resolve(process.cwd(), 'dist', 'static-api');
const READERS_DIR = path.join(OUT_DIR, 'readers');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data));
}

async function main() {
  console.log('[Snapshot] Initializing SQLite database...');
  initDb();

  // Optional cloud LLM secrets from GitHub Actions Secrets (e.g. Claude Opus 5.5)
  if (process.env.LLM_API_KEY) {
    updateSettings({
      llm_enabled: 'true',
      llm_api_key: process.env.LLM_API_KEY,
      llm_base_url: process.env.LLM_BASE_URL || 'https://api.anthropic.com/v1',
      llm_model: process.env.LLM_MODEL || 'claude-opus-5.5',
      llm_provider_format: process.env.LLM_PROVIDER_FORMAT || 'auto',
    });
    console.log(`[Snapshot] Cloud LLM configured: ${process.env.LLM_MODEL || 'claude-opus-5.5'}`);
  }

  if (process.env.WORKER_URL) {
    updateSettings({ worker_url: process.env.WORKER_URL });
  }

  if (!SKIP_SYNC) {
    console.log('[Snapshot] Syncing global AI sources...');
    const syncRes = await syncAllSources((p) => {
      if (p.completed % 5 === 0 || p.completed === p.total) {
        console.log(`  Sources: ${p.completed}/${p.total} (new: ${p.totalInserted})`);
      }
    });
    console.log(`[Snapshot] Synced ${syncRes.successCount}/${syncRes.totalSources} sources, +${syncRes.totalInserted} articles.`);

    console.log('[Snapshot] Syncing GitHub AI Rising repos...');
    try {
      const gh = await syncGithubTrendingAi();
      console.log(`  GitHub AI repos: ${gh.count}`);
    } catch (e) {
      console.warn('  GitHub sync warning:', e?.message);
    }

    const lbInfo = getLeaderboardLastUpdated();
    if (lbInfo.count === 0 || Date.now() - lbInfo.updatedAt > 90 * 60_000) {
      console.log('[Snapshot] Syncing Artificial Analysis Global LLM Leaderboard...');
      try {
        const lb = await syncLlmLeaderboard();
        console.log(`  Leaderboard models: ${lb.count}`);
      } catch (e) {
        console.warn('  Leaderboard sync warning:', e?.message);
      }
    }

    console.log('[Snapshot] Translating newest English headlines...');
    const tr = await translateUntranslatedBatch(60);
    console.log(`  Translated ${tr.translated} articles.`);

    // If cloud LLM key is set, also auto-generate executive AI briefing if stale (> 3h)
    const settings = getSettings();
    if (settings.llm_enabled === 'true' && settings.llm_api_key) {
      const cockpitCheck = getCockpitData();
      const lastB = cockpitCheck.latestBriefing?.created_at || 0;
      const missingClickableRefs = !cockpitCheck.latestBriefing?.content?.includes('[#id:');
      if (Date.now() - lastB > 3 * 3_600_000 || missingClickableRefs) {
        try {
          console.log('[Snapshot] Generating LLM executive briefing...');
          await generateDailyAiBriefing();
        } catch (e) {
          console.warn('  LLM briefing skipped:', e?.message);
        }
      }
    }
  }

  fs.mkdirSync(READERS_DIR, { recursive: true });

  console.log('[Snapshot] Building 24h & 48h structured Chinese briefings...');
  const briefing24 = await buildStructuredBriefing({ windowHours: 24, ensureTranslation: true });
  const briefing48 = await buildStructuredBriefing({ windowHours: 48, ensureTranslation: true });

  // Pre-build full Chinese readers + 10-second Signal Cards + Deep Interpretations
  // for every article featured in today's briefing AND referenced in LLM executive briefing (0ms instant open on mobile!)
  const briefingArticleIds = new Map();
  const llmContent = briefing24.llmBriefing?.content || '';
  const refIdMatches = [...llmContent.matchAll(/\[#id:([^\]]+)\]/g)].map((m) => m[1]);
  for (const refId of refIdMatches) {
    const found = (briefing24.referencePool || []).find((a) => a.id === refId);
    if (found && !briefingArticleIds.has(found.id)) briefingArticleIds.set(found.id, found);
  }
  for (const sec of briefing24.sections || []) {
    for (const item of sec.items || []) {
      if (!briefingArticleIds.has(item.id)) briefingArticleIds.set(item.id, item);
    }
  }

  const preCacheTargets = Array.from(briefingArticleIds.values()).slice(0, 16);
  console.log(`[Snapshot] Pre-caching full Chinese reader + Signal Card for ${preCacheTargets.length} briefing articles (4x parallel)...`);
  let cachedCount = 0;
  async function runPool(items, concurrency, workerFn) {
    let idx = 0;
    await Promise.all(
      Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
        while (idx < items.length) {
          const item = items[idx++];
          await workerFn(item);
        }
      })
    );
  }
  await runPool(preCacheTargets, 4, async (item) => {
    try {
      const reader = await getTranslatedArticleReader(item, { forceRefresh: false });
      const interpretation = reader.restricted
        ? null
        : await interpretArticleSignalWithReader(item, reader, { forceLlm: false });
      writeJson(path.join(READERS_DIR, `${item.id}.json`), {
        article: item,
        reader: { ...reader, interpretation },
      });
      cachedCount++;
    } catch {
      // Skip unreachable item; Cloudflare Worker handles cold reads on demand
    }
  });
  console.log(`  Pre-cached ${cachedCount} full Chinese reader views.`);

  // Pre-cache top 8 GitHub AI Rising repo Chinese readers in parallel for instant in-app viewing
  const reposDir = path.join(OUT_DIR, 'repos');
  fs.mkdirSync(reposDir, { recursive: true });
  const ghTargets = getGithubTrendingList(8);
  console.log(`[Snapshot] Pre-caching in-app Chinese README readers for ${ghTargets.length} GitHub repos (4x parallel)...`);
  await runPool(ghTargets, 4, async (r) => {
    try {
      const readerData = await getGithubRepoReader(r.fullName);
      const safeKey = r.fullName.replace(/[^a-zA-Z0-9._-]/g, '__');
      writeJson(path.join(reposDir, `${safeKey}.json`), readerData);
    } catch {
      // skip
    }
  });

  // Export all static API JSON bundles
  const stats = getStats();
  const settings = getSettings();
  const cockpit = {
    ...getCockpitData(),
    githubTrending: getGithubTrendingList(14),
    leaderboardMini: getLeaderboardMiniSummary(),
  };
  const allArticles = queryArticles({
    timeRange: 'all',
    sort: 'latest',
    hideRestricted: true,
    hideNoise: true,
    cluster: false,
    limit: 320,
    offset: 0,
  });
  const leaderboardAll = queryLeaderboard({
    dimension: 'intelligence',
    dedupe: false,
    limit: 250,
  });

  writeJson(path.join(OUT_DIR, 'bootstrap.json'), {
    mode: 'cloud',
    generatedAt: Date.now(),
    categories: CATEGORIES,
    topics: TOPIC_META,
    stats,
    sync: {
      syncInProgress: false,
      currentProgress: null,
      nextSyncAt: Date.now() + 30 * 60_000,
    },
    settings: {
      refresh_interval_minutes: '30',
      auto_translate: 'true',
      display_lang: 'zh',
      open_mode: 'reader',
      hide_restricted: 'true',
      llm_enabled: 'false',
      llm_provider_format: 'auto',
      llm_base_url: 'https://api.anthropic.com/v1',
      llm_model: 'claude-opus-5.5',
      llm_api_key: '',
      llm_api_key_set: false,
      worker_url: process.env.WORKER_URL || settings.worker_url || '',
    },
  });

  writeJson(path.join(OUT_DIR, 'briefing-24.json'), briefing24);
  writeJson(path.join(OUT_DIR, 'briefing-48.json'), briefing48);
  writeJson(path.join(OUT_DIR, 'cockpit.json'), cockpit);
  writeJson(path.join(OUT_DIR, 'articles.json'), allArticles);
  writeJson(path.join(OUT_DIR, 'leaderboard.json'), leaderboardAll);
  writeJson(path.join(OUT_DIR, 'sources.json'), { sources: listSources() });

  console.log(`[Snapshot] Static cloud snapshot written to ${OUT_DIR}`);
}

main().catch((err) => {
  console.error('[Snapshot] Fatal error:', err);
  process.exit(1);
});
