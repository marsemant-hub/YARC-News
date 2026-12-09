import { getSettings, getStats } from './db.js';
import { syncAllSources } from './fetcher.js';
import { translateUntranslatedBatch } from './translator.js';
import { getGithubTrendingList, syncGithubTrendingAi } from './githubTrending.js';
import { getLeaderboardLastUpdated, syncLlmLeaderboard } from './leaderboard.js';
import { buildStructuredBriefing } from './briefingEngine.js';

const sseClients = new Set();
let syncInProgress = false;
let lastSyncResult = null;
let currentProgress = null;
let schedulerTimer = null;
let nextSyncAt = 0;

export function addSseClient(res) {
  sseClients.add(res);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function broadcastEvent(event, payload) {
  const data = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(data);
    } catch {
      sseClients.delete(client);
    }
  }
}

export function getSyncState() {
  return {
    syncInProgress,
    currentProgress,
    lastSyncResult,
    nextSyncAt,
  };
}

export async function triggerSync({ reason = 'manual' } = {}) {
  if (syncInProgress) {
    return { alreadyRunning: true, currentProgress };
  }

  syncInProgress = true;
  currentProgress = { completed: 0, total: 0, totalInserted: 0, phase: 'fetching' };
  broadcastEvent('sync:start', { reason, startedAt: Date.now() });

  try {
    const result = await syncAllSources((progress) => {
      currentProgress = { ...progress, phase: 'fetching' };
      broadcastEvent('sync:progress', currentProgress);
    });

    // Also refresh GitHub AI Rising Repos in parallel/after RSS
    try {
      const gh = await syncGithubTrendingAi();
      result.githubRepos = gh.count;
    } catch {
      result.githubRepos = 0;
    }

    // Refresh LLM Leaderboard if empty or older than 2 hours
    try {
      const lbInfo = getLeaderboardLastUpdated();
      if (lbInfo.count === 0 || Date.now() - lbInfo.updatedAt > 2 * 3_600_000) {
        const lb = await syncLlmLeaderboard();
        result.leaderboardModels = lb.count;
        broadcastEvent('leaderboard:updated', { count: lb.count, updatedAt: lb.updatedAt });
      }
    } catch {
      // Keep existing cached leaderboard
    }

    lastSyncResult = { ...result, reason };
    broadcastEvent('sync:fetched', lastSyncResult);

    // Run background translation for newly fetched English titles/summaries
    const settings = getSettings();
    if (settings.auto_translate === 'true') {
      currentProgress = { ...currentProgress, phase: 'translating' };
      broadcastEvent('sync:translating', { phase: 'translating' });
      const tr = await translateUntranslatedBatch(45, (tp) => {
        broadcastEvent('translate:progress', tp);
      });
      lastSyncResult.translated = tr.translated;
    }

    // Pre-warm structured Chinese briefing cache so opening homepage is instant
    try {
      await buildStructuredBriefing({ windowHours: 24, ensureTranslation: true });
    } catch {
      // ignore pre-warm error
    }

    broadcastEvent('sync:done', {
      ...lastSyncResult,
      stats: getStats(),
    });

    return lastSyncResult;
  } catch (err) {
    broadcastEvent('sync:error', { message: err?.message || '同步失败' });
    throw err;
  } finally {
    syncInProgress = false;
    currentProgress = null;
    scheduleNextSync();
  }
}

export function scheduleNextSync() {
  if (schedulerTimer) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }
  const settings = getSettings();
  const minutes = Math.max(5, Math.min(360, Number(settings.refresh_interval_minutes || 20)));
  const delayMs = minutes * 60_000;
  nextSyncAt = Date.now() + delayMs;

  schedulerTimer = setTimeout(() => {
    triggerSync({ reason: 'scheduled' }).catch((err) => {
      console.error('[Scheduler] Scheduled sync failed:', err?.message);
    });
  }, delayMs);

  broadcastEvent('scheduler:updated', { nextSyncAt, intervalMinutes: minutes });
}

export function startScheduler() {
  const stats = getStats();
  const settings = getSettings();
  const intervalMs = Math.max(5, Number(settings.refresh_interval_minutes || 20)) * 60_000;
  const lastSyncAt = stats.sources.lastSyncAt || 0;
  const isStale = stats.total === 0 || Date.now() - lastSyncAt > Math.min(intervalMs, 15 * 60_000);

  if (isStale) {
    // Start initial background sync shortly after server listens
    setTimeout(() => {
      triggerSync({ reason: 'startup' }).catch((err) => {
        console.error('[Scheduler] Startup sync failed:', err?.message);
      });
    }, 800);
  } else {
    scheduleNextSync();
    // Ensure GitHub Trending AI is populated on first run after upgrade
    if (getGithubTrendingList(1).length === 0) {
      setTimeout(() => {
        syncGithubTrendingAi()
          .then(() => broadcastEvent('github:updated', { ok: true }))
          .catch(() => {});
      }, 1000);
    }
    // Ensure LLM Leaderboard is populated on first run after upgrade
    const lbInfo = getLeaderboardLastUpdated();
    if (lbInfo.count === 0 || Date.now() - lbInfo.updatedAt > 4 * 3_600_000) {
      setTimeout(() => {
        syncLlmLeaderboard()
          .then((lb) => broadcastEvent('leaderboard:updated', lb))
          .catch(() => {});
      }, 1500);
    }
    // Still translate any leftover untranslated articles quietly
    if (settings.auto_translate === 'true') {
      setTimeout(() => {
        translateUntranslatedBatch(30).catch(() => {});
      }, 2000);
    }
  }
}
