import { smartFetch } from './httpClient.js';
import { getDb, getSettings } from './db.js';

function extractBalancedJsonArray(text, marker) {
  const markerIdx = text.indexOf(marker);
  if (markerIdx === -1) return null;
  const start = markerIdx + marker.length;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function toPct(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
  const n = Number(val);
  // Scores in AA are 0..1 ratios; convert to 0..100 percentage
  if (n >= 0 && n <= 1.001) return Number((n * 100).toFixed(1));
  return Number(n.toFixed(1));
}

function computeCodingScore(scores = {}) {
  const candidates = [
    scores['frontiercode-2-0'],
    scores['frontiercode'],
    scores['terminalbench-4-1'],
    scores['terminalbench-4-0'],
    scores['terminalbench-hard'],
    scores['scicode'],
    scores['automationbench-aa'],
  ]
    .map(toPct)
    .filter((v) => v !== null && v > 0);
  if (!candidates.length) return null;
  const avg = candidates.reduce((a, b) => a + b, 0) / candidates.length;
  return Number(avg.toFixed(1));
}

function computeReasoningScore(scores = {}) {
  const candidates = [
    scores['hle-diamond'],
    scores['humanitys-last-exam'],
    scores['gpqa-diamond'],
    scores['critpt-v2-hard'],
    scores['critpt'],
  ]
    .map(toPct)
    .filter((v) => v !== null && v > 0);
  if (!candidates.length) return null;
  const avg = candidates.reduce((a, b) => a + b, 0) / candidates.length;
  return Number(avg.toFixed(1));
}

function computeBlendedPrice(inputPrice, outputPrice) {
  if (inputPrice == null && outputPrice == null) return null;
  const inp = Number(inputPrice ?? 0);
  const out = Number(outputPrice ?? 0);
  // Standard 3:1 input-to-output blended price per 1M tokens
  return Number(((inp * 3 + out) / 4).toFixed(3));
}

function computeValueScore(intelligenceIndex, blendedPrice) {
  if (!intelligenceIndex || intelligenceIndex < 30 || blendedPrice == null || blendedPrice <= 0) {
    return null;
  }
  // Reward high intelligence at low blended price on a readable 0-100 scale
  const raw = (intelligenceIndex * 1.35) / Math.log10(blendedPrice * 10 + 2.2);
  return Number(raw.toFixed(1));
}

export async function syncLlmLeaderboard() {
  const settings = getSettings();
  const res = await smartFetch(
    'https://artificialanalysis.ai/leaderboards/models',
    {
      timeoutMs: 20_000,
      accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
    settings
  );

  if (!res.ok) {
    throw new Error(`Artificial Analysis HTTP ${res.status}`);
  }

  const html = await res.text();
  const chunks = [...html.matchAll(/self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g)]
    .map((m) => {
      try {
        return JSON.parse('"' + m[1] + '"');
      } catch {
        return '';
      }
    })
    .join('');

  const rawJson = extractBalancedJsonArray(chunks, '"initialModels":');
  if (!rawJson) {
    throw new Error('未能解析 Artificial Analysis 榜单数据结构');
  }

  const rawModels = JSON.parse(rawJson);
  if (!Array.isArray(rawModels) || !rawModels.length) {
    throw new Error('Artificial Analysis 返回模型列表为空');
  }

  const db = getDb();
  const now = Date.now();

  const upsert = db.prepare(`
    INSERT OR REPLACE INTO llm_leaderboard (
      id, slug, name, short_name, creator, creator_color,
      is_open_weights, is_reasoning, deprecated, context_window,
      intelligence_index, coding_score, reasoning_score, omniscience_score,
      price_input, price_output, price_blended, value_score,
      output_speed, ttft, raw_scores_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let saved = 0;
  for (const m of rawModels) {
    if (!m.id || !m.name) continue;
    const intelligenceIndex =
      m.intelligenceIndex != null && !Number.isNaN(Number(m.intelligenceIndex))
        ? Number(Number(m.intelligenceIndex).toFixed(1))
        : null;
    const codingScore = computeCodingScore(m.scores);
    const reasoningScore = computeReasoningScore(m.scores);
    const omniscienceScore =
      m.omniscience != null && !Number.isNaN(Number(m.omniscience))
        ? Number(Number(m.omniscience).toFixed(1))
        : null;

    // Keep models that have at least one benchmark score
    if (intelligenceIndex === null && codingScore === null && reasoningScore === null) {
      continue;
    }

    const priceInput = m.price1mInputTokens != null ? Number(m.price1mInputTokens) : null;
    const priceOutput = m.price1mOutputTokens != null ? Number(m.price1mOutputTokens) : null;
    const priceBlended = computeBlendedPrice(priceInput, priceOutput);
    const valueScore = computeValueScore(intelligenceIndex, priceBlended);
    const outputSpeed =
      m.outputSpeed != null && !Number.isNaN(Number(m.outputSpeed))
        ? Number(Number(m.outputSpeed).toFixed(1))
        : null;
    const ttft =
      m.timeToFirstToken != null && !Number.isNaN(Number(m.timeToFirstToken))
        ? Number(Number(m.timeToFirstToken).toFixed(2))
        : null;

    const slug = m.release?.slug || m.shortName || m.name;

    upsert.run(
      String(m.id),
      String(slug),
      String(m.name),
      String(m.shortName || m.name),
      String(m.modelCreatorName || 'Unknown'),
      String(m.modelCreatorColor || '#64748b'),
      m.isOpenWeights ? 1 : 0,
      m.isReasoning ? 1 : 0,
      m.deprecated ? 1 : 0,
      Number(m.contextWindowTokens || 0),
      intelligenceIndex,
      codingScore,
      reasoningScore,
      omniscienceScore,
      priceInput,
      priceOutput,
      priceBlended,
      valueScore,
      outputSpeed,
      ttft,
      JSON.stringify(m.scores || {}),
      now
    );
    saved++;
  }

  return { count: saved, updatedAt: now };
}

function formatLeaderboardRow(r) {
  let rawScores = {};
  try {
    rawScores = JSON.parse(r.raw_scores_json || '{}');
  } catch {
    rawScores = {};
  }

  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    shortName: r.short_name,
    creator: r.creator,
    creatorColor: r.creator_color || '#64748b',
    isOpenWeights: Boolean(r.is_open_weights),
    isReasoning: Boolean(r.is_reasoning),
    deprecated: Boolean(r.deprecated),
    contextWindow: r.context_window || 0,
    intelligenceIndex: r.intelligence_index,
    codingScore: r.coding_score,
    reasoningScore: r.reasoning_score,
    omniscienceScore: r.omniscience_score,
    priceInput: r.price_input,
    priceOutput: r.price_output,
    priceBlended: r.price_blended,
    valueScore: r.value_score,
    outputSpeed: r.output_speed,
    ttft: r.ttft,
    highlights: {
      frontierCode: toPct(rawScores['frontiercode-2-0'] ?? rawScores['frontiercode']),
      terminalBench: toPct(rawScores['terminalbench-4-1'] ?? rawScores['terminalbench-hard']),
      hle: toPct(rawScores['hle-diamond'] ?? rawScores['humanitys-last-exam']),
      gpqa: toPct(rawScores['gpqa-diamond']),
      mmmuPro: toPct(rawScores['mmmu-pro']),
    },
    updatedAt: r.updated_at,
  };
}

export function getLeaderboardLastUpdated() {
  const row = getDb().prepare('SELECT MAX(updated_at) AS ts, COUNT(*) AS cnt FROM llm_leaderboard').get();
  return { updatedAt: row?.ts || 0, count: row?.cnt || 0 };
}

export function queryLeaderboard({
  dimension = 'intelligence', // 'intelligence' | 'coding' | 'reasoning' | 'open' | 'value' | 'speed'
  license = 'all', // 'all' | 'open' | 'closed'
  creator = '',
  search = '',
  dedupe = true,
  limit = 60,
} = {}) {
  const rows = getDb()
    .prepare('SELECT * FROM llm_leaderboard WHERE deprecated = 0')
    .all()
    .map(formatLeaderboardRow);

  if (!rows.length) {
    return {
      models: [],
      creators: [],
      total: 0,
      updatedAt: 0,
      source: 'Artificial Analysis',
      sourceUrl: 'https://artificialanalysis.ai/leaderboards/models',
    };
  }

  const updatedAt = Math.max(...rows.map((r) => r.updatedAt || 0));

  // Build creator list with counts (for filter pills)
  const creatorCountMap = {};
  for (const r of rows) {
    if (r.intelligenceIndex != null) {
      creatorCountMap[r.creator] = (creatorCountMap[r.creator] || 0) + 1;
    }
  }
  const creators = Object.entries(creatorCountMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 14)
    .map(([name, count]) => ({ name, count }));

  // Filter
  let filtered = rows.filter((m) => {
    if (dimension === 'open' && !m.isOpenWeights) return false;
    if (license === 'open' && !m.isOpenWeights) return false;
    if (license === 'closed' && m.isOpenWeights) return false;
    if (creator && m.creator !== creator) return false;
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      if (!m.name.toLowerCase().includes(q) && !m.creator.toLowerCase().includes(q)) {
        return false;
      }
    }

    if (dimension === 'intelligence' || dimension === 'open') return m.intelligenceIndex != null;
    if (dimension === 'coding') return m.codingScore != null;
    if (dimension === 'reasoning') return m.reasoningScore != null;
    if (dimension === 'value') return m.valueScore != null && (m.intelligenceIndex || 0) >= 38;
    if (dimension === 'speed') return m.outputSpeed != null && (m.intelligenceIndex || 0) >= 38;
    return true;
  });

  // Sort by dimension
  const metricGetter = (m) => {
    if (dimension === 'coding') return m.codingScore ?? -1;
    if (dimension === 'reasoning') return m.reasoningScore ?? -1;
    if (dimension === 'value') return m.valueScore ?? -1;
    if (dimension === 'speed') return m.outputSpeed ?? -1;
    return m.intelligenceIndex ?? -1;
  };

  filtered.sort((a, b) => {
    const diff = metricGetter(b) - metricGetter(a);
    if (diff !== 0) return diff;
    return (b.intelligenceIndex ?? -1) - (a.intelligenceIndex ?? -1);
  });

  // Dedupe by release family slug (keeping the strongest effort variant per model family)
  if (dedupe) {
    const seenSlugs = new Set();
    filtered = filtered.filter((m) => {
      const key = (m.slug || m.name).toLowerCase();
      if (seenSlugs.has(key)) return false;
      seenSlugs.add(key);
      return true;
    });
  }

  return {
    models: filtered.slice(0, limit).map((m, idx) => ({ ...m, rank: idx + 1 })),
    creators,
    total: filtered.length,
    updatedAt,
    source: 'Artificial Analysis',
    sourceUrl: 'https://artificialanalysis.ai/leaderboards/models',
  };
}

export function getLeaderboardMiniSummary() {
  const topOverall = queryLeaderboard({ dimension: 'intelligence', dedupe: true, limit: 5 });
  const topOpen = queryLeaderboard({ dimension: 'open', dedupe: true, limit: 5 });
  return {
    topOverall: topOverall.models,
    topOpen: topOpen.models,
    updatedAt: topOverall.updatedAt,
  };
}
