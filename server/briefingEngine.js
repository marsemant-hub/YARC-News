import {
  getArticleById,
  getDb,
  getLatestBriefing,
  getSettings,
  formatArticleRow,
  updateArticleTranslation,
} from './db.js';
import { clusterArticles } from './classifier.js';
import { getGithubTrendingList } from './githubTrending.js';
import { getLeaderboardMiniSummary } from './leaderboard.js';
import { translateText } from './translator.js';

function cleanSummaryText(text = '') {
  if (!text) return '';
  return String(text)
    .replace(/Hacker News 热议话题（[^）]*）\s*(—\s*讨论页:\s*\S+)?/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimSentences(text, maxChars = 135) {
  const clean = cleanSummaryText(text);
  if (!clean) return '';
  if (clean.length <= maxChars) return clean;
  // Prefer ending cleanly at a Chinese/English sentence boundary
  const slice = clean.slice(0, maxChars);
  const lastEnd = Math.max(
    slice.lastIndexOf('。'),
    slice.lastIndexOf('！'),
    slice.lastIndexOf('？'),
    slice.lastIndexOf('. '),
    slice.lastIndexOf('；')
  );
  if (lastEnd >= maxChars * 0.45) {
    return slice.slice(0, lastEnd + 1).trim();
  }
  return slice.trimEnd() + '…';
}

function getEditionLabel(date = new Date()) {
  const h = date.getHours();
  if (h < 11) return '早报';
  if (h < 15) return '午报';
  if (h < 20) return '晚报';
  return '夜报';
}

async function ensureChineseForBriefingItems(items, settings) {
  if (!items.length) return items;
  const needTranslate = items.filter(
    (item) =>
      item.lang === 'en' &&
      (!item.titleZh ||
        item.titleZh === item.title ||
        (item.summary && (!item.summaryZh || item.summaryZh === item.summary)))
  );

  if (!needTranslate.length) return items;

  const CONCURRENCY = 5;
  const queue = [...needTranslate];

  async function worker() {
    while (queue.length > 0) {
      const item = queue.shift();
      if (!item) break;
      try {
        let titleZh = item.titleZh;
        if (!titleZh || titleZh === item.title) {
          const t = await translateText(item.title, settings);
          if (t) titleZh = t;
        }
        let summaryZh = item.summaryZh;
        const cleanRawSummary = cleanSummaryText(item.summary);
        if (cleanRawSummary && (!summaryZh || summaryZh === item.summary)) {
          const s = await translateText(cleanRawSummary.slice(0, 380), settings);
          if (s) summaryZh = s;
        }
        if (titleZh || summaryZh) {
          item.titleZh = titleZh || item.title;
          item.summaryZh = summaryZh || item.summaryZh || '';
          updateArticleTranslation(item.id, {
            titleZh: item.titleZh,
            summaryZh: item.summaryZh,
          });
        }
      } catch {
        // Skip failed translation
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker())
  );
  return items;
}

function toBriefingEntry(item, tagLabel = '') {
  const titleZh = item.titleZh || item.title;
  const rawSummary = item.summaryZh || item.summary || '';
  const digest = trimSentences(rawSummary, 140);
  const relatedCount = item.related?.length || 0;

  return {
    id: item.id,
    title: titleZh,
    originalTitle: item.title,
    digest,
    sourceName: item.sourceName,
    category: item.category,
    lang: item.lang,
    url: item.url,
    domain: item.domain,
    discussionUrl: item.discussionUrl || '',
    publishedAt: item.publishedAt,
    score: item.score || 0,
    commentsCount: item.commentsCount || 0,
    signalTier: item.signalTier || 'B',
    entities: item.entities || [],
    topics: item.topics || [],
    tagLabel,
    relatedCount,
    related: item.related || [],
    isRead: item.isRead,
    isBookmarked: item.isBookmarked,
    aiSummary: item.aiSummary || '',
    summary: item.summary || '',
    summaryZh: item.summaryZh || '',
    titleZh,
  };
}

function buildCopyableMarkdown(briefing) {
  const lines = [
    `# ${briefing.title}`,
    `> ${briefing.dateText} · ${briefing.edition} · 更新于 ${new Date(briefing.generatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`,
    '',
    briefing.overview,
    '',
  ];

  if (briefing.llmBriefing?.content) {
    lines.push('## AI 主编深度综述', '', briefing.llmBriefing.content, '');
  }

  for (const section of briefing.sections) {
    if (!section.items.length) continue;
    lines.push(`## ${section.title}`);
    section.items.forEach((item, idx) => {
      const meta = [
        item.sourceName,
        item.relatedCount > 0 ? `${item.relatedCount + 1}家报道` : '',
        item.score > 0 ? `▲${item.score}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      lines.push(`${idx + 1}. **${item.title}**（${meta}）`);
      if (item.digest) lines.push(`   ${item.digest}`);
    });
    lines.push('');
  }

  if (briefing.openSourceHighlights?.length) {
    lines.push('## 开源项目速览（GitHub AI 飙升）');
    briefing.openSourceHighlights.forEach((r, idx) => {
      lines.push(`${idx + 1}. **${r.fullName}** (★${r.stars})：${r.descriptionZh || r.description}`);
    });
    lines.push('');
  }

  return lines.join('\n').trim();
}

export async function buildStructuredBriefing({ windowHours = 24, ensureTranslation = true } = {}) {
  const db = getDb();
  const settings = getSettings();
  const accessClause =
    settings.hide_restricted !== 'false'
      ? "access_status != 'restricted' AND is_noise = 0"
      : 'is_noise = 0';

  const now = Date.now();
  let effectiveHours = windowHours;
  let rows = db
    .prepare(
      `SELECT * FROM articles
       WHERE ${accessClause} AND published_at >= ?
       ORDER BY CASE signal_tier WHEN 'S' THEN 3 WHEN 'A' THEN 2 ELSE 1 END DESC, hot_score DESC, published_at DESC
       LIMIT 160`
    )
    .all(now - windowHours * 3_600_000)
    .map(formatArticleRow);

  // If 24h has fewer than 12 distinct articles (e.g. quiet weekend morning), widen smoothly to 48h or 72h
  if (rows.length < 12 && windowHours < 48) {
    effectiveHours = 48;
    rows = db
      .prepare(
        `SELECT * FROM articles
         WHERE ${accessClause} AND published_at >= ?
         ORDER BY CASE signal_tier WHEN 'S' THEN 3 WHEN 'A' THEN 2 ELSE 1 END DESC, hot_score DESC, published_at DESC
         LIMIT 160`
      )
      .all(now - 48 * 3_600_000)
      .map(formatArticleRow);
  }
  if (rows.length < 10) {
    effectiveHours = 72;
    rows = db
      .prepare(
        `SELECT * FROM articles
         WHERE ${accessClause} AND published_at >= ?
         ORDER BY CASE signal_tier WHEN 'S' THEN 3 WHEN 'A' THEN 2 ELSE 1 END DESC, hot_score DESC, published_at DESC
         LIMIT 160`
      )
      .all(now - 72 * 3_600_000)
      .map(formatArticleRow);
  }

  const clustered = clusterArticles(rows);

  // Rank clustered stories by signal tier + multi-source convergence + hotness
  const ranked = [...clustered].sort((a, b) => {
    const tierVal = (x) => (x.signalTier === 'S' ? 3 : x.signalTier === 'A' ? 2 : 1);
    const tDiff = tierVal(b) - tierVal(a);
    if (tDiff !== 0) return tDiff;
    const scoreA = (a.hotScore || 0) + (a.related?.length || 0) * 20;
    const scoreB = (b.hotScore || 0) + (b.related?.length || 0) * 20;
    return scoreB - scoreA;
  });

  const usedIds = new Set();
  const pickFrom = (predicate, limit) => {
    const picked = [];
    for (const item of ranked) {
      if (usedIds.has(item.id)) continue;
      if (predicate(item)) {
        usedIds.add(item.id);
        picked.push(item);
        if (picked.length >= limit) break;
      }
    }
    return picked;
  };

  // Section 1: Core Headlines (Top 5 non-paper high-signal stories, max 2 per source for diversity)
  const sourceUseCount = {};
  const coreRaw = [];
  for (const item of ranked) {
    if (item.category === 'papers' && item.score < 35) continue;
    const sc = sourceUseCount[item.sourceId] || 0;
    if (sc >= 2) continue;
    sourceUseCount[item.sourceId] = sc + 1;
    usedIds.add(item.id);
    coreRaw.push(item);
    if (coreRaw.length >= 5) break;
  }

  // Section 2: Model Releases, Agents & Products
  const productRaw = pickFrom(
    (item) =>
      item.category !== 'papers' &&
      (item.topics?.includes('release') ||
        item.topics?.includes('agent') ||
        item.topics?.includes('multimodal') ||
        item.topics?.includes('llm')),
    4
  );

  // Section 3: Business, Chips & Industry Moves
  const industryRaw = pickFrom(
    (item) =>
      item.category !== 'papers' &&
      (item.topics?.includes('business') || item.category === 'media' || item.category === 'chinese'),
    4
  );

  // Section 4: Top Research & Papers
  const papersRaw = pickFrom(
    (item) => item.category === 'papers' || item.topics?.includes('paper'),
    4
  );

  // Translate all selected briefing items to guarantee pure fluent Chinese
  const allSelected = [...coreRaw, ...productRaw, ...industryRaw, ...papersRaw];
  if (ensureTranslation && settings.auto_translate === 'true') {
    await ensureChineseForBriefingItems(allSelected, settings);
  }

  // Compute entity pulse for the executive overview sentence
  const entityCounts = {};
  for (const item of clustered) {
    for (const e of item.entities || []) {
      entityCounts[e] = (entityCounts[e] || 0) + 1;
    }
  }
  const topEntities = Object.entries(entityCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([name]) => name);

  const mergedDuplicates = Math.max(0, rows.length - clustered.length);
  const sTierCount = clustered.filter((c) => c.signalTier === 'S').length;

  const focusStr = topEntities.length
    ? `焦点集中在 ${topEntities.join('、')}`
    : '覆盖全球一线实验室与开源社区';

  const overview = `过去 ${effectiveHours} 小时共监测到 ${clustered.length} 起去重后的 AI 动态（其中 ${sTierCount} 条重磅信号${
    mergedDuplicates > 0 ? `，已自动合并 ${mergedDuplicates} 条多源重复报道` : ''
  }），${focusStr}。以下为你提炼出最值得关注的 ${allSelected.length} 条核心简讯，预计阅读 2 分钟。`;

  const sections = [
    {
      id: 'core',
      num: '01',
      title: '今日核心要闻',
      subtitle: '全球 AI 圈最具影响力的头条事件',
      items: coreRaw.map((item) => toBriefingEntry(item, item.entities?.[0] || item.sourceName)),
    },
    {
      id: 'product',
      num: '02',
      title: '模型发布与 Agent 进展',
      subtitle: '新模型、AI 编程工具与多模态能力更新',
      items: productRaw.map((item) => toBriefingEntry(item, item.entities?.[0] || '产品')),
    },
    {
      id: 'industry',
      num: '03',
      title: '商业、算力与行业风向',
      subtitle: '融资估值、芯片算力与大厂战略博弈',
      items: industryRaw.map((item) => toBriefingEntry(item, item.entities?.[0] || '行业')),
    },
    {
      id: 'papers',
      num: '04',
      title: '前沿研究与高赞论文',
      subtitle: '值得关注的技术报告与社区精选论文',
      items: papersRaw.map((item) => toBriefingEntry(item, item.score > 0 ? `${item.score} 赞` : '论文')),
    },
  ].filter((sec) => sec.items.length > 0);

  // Pull GitHub rising highlights & ensure Chinese descriptions
  const ghList = getGithubTrendingList(4);
  if (ensureTranslation && settings.auto_translate === 'true') {
    for (const r of ghList) {
      if (r.description && !/[\u4e00-\u9fff]/.test(r.descriptionZh || '')) {
        try {
          const zh = await translateText(r.description, settings);
          if (zh) {
            r.descriptionZh = zh;
            db.prepare('UPDATE github_trending SET description_zh = ? WHERE id = ?').run(zh, r.id);
          }
        } catch {
          // ignore
        }
      }
    }
  }

  // Pull Top LLM snapshot
  const lbMini = getLeaderboardMiniSummary();
  const modelSnapshot = {
    topOverall: lbMini.topOverall?.[0] || null,
    topSecond: lbMini.topOverall?.[1] || null,
    topThird: lbMini.topOverall?.[2] || null,
    topOpen: lbMini.topOpen?.[0] || null,
  };

  const nowDate = new Date();
  const dateText = `${nowDate.getFullYear()}年${nowDate.getMonth() + 1}月${nowDate.getDate()}日`;
  const edition = getEditionLabel(nowDate);
  const llmBriefing = getLatestBriefing();

  // Guarantee EVERY article ID referenced by llmBriefing ([#id:...]) is present in referencePool
  const refMap = new Map();
  for (const item of ranked.slice(0, 35)) {
    refMap.set(item.id, toBriefingEntry(item, item.entities?.[0] || item.sourceName));
  }
  if (llmBriefing?.content) {
    const idRegex = /\[#id:([^\]]+)\]/g;
    let m;
    while ((m = idRegex.exec(llmBriefing.content)) !== null) {
      const refId = m[1].trim();
      if (refId && !refMap.has(refId)) {
        const found = getArticleById(refId);
        if (found) {
          refMap.set(refId, toBriefingEntry(found, found.entities?.[0] || found.sourceName));
        }
      }
    }
  }

  const briefing = {
    title: '全球 AI 讯息简报',
    dateText,
    edition,
    windowHours: effectiveHours,
    generatedAt: now,
    totalMonitored: clustered.length,
    sTierCount,
    mergedDuplicates,
    topEntities,
    overview,
    sections,
    referencePool: Array.from(refMap.values()),
    openSourceHighlights: ghList,
    modelSnapshot,
    llmBriefing,
  };

  briefing.copyableMarkdown = buildCopyableMarkdown(briefing);
  return briefing;
}
