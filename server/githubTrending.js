import { smartFetch } from './httpClient.js';
import { getDb, getSettings } from './db.js';
import { translateText } from './translator.js';
import { polishExistingChinese } from './aiGlossary.js';
import { callLlmChat, hasUsableLlmConfig } from './llmClient.js';

export async function syncGithubTrendingAi() {
  const settings = getSettings();
  const since30d = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const since7d = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

  // Query 1: New fast-rising AI repos created in last 30 days
  // Query 2: Active AI/Agent repos pushed in last 7 days with strong star traction
  const queries = [
    `https://api.github.com/search/repositories?q=(ai+OR+llm+OR+agent+OR+mcp+OR+claude+OR+deepseek)+created:>${since30d}+stars:>120&sort=stars&order=desc&per_page=14`,
    `https://api.github.com/search/repositories?q=(topic:llm+OR+topic:ai-agent+OR+topic:mcp)+pushed:>${since7d}+stars:>500&sort=updated&order=desc&per_page=10`,
  ];

  const repoMap = new Map();

  for (const url of queries) {
    try {
      const res = await smartFetch(
        url,
        {
          timeoutMs: 14_000,
          accept: 'application/vnd.github+json',
          headers: { 'X-GitHub-Api-Version': '2022-11-28' },
        },
        settings
      );
      if (!res.ok) continue;
      const data = await res.json();
      for (const item of data.items || []) {
        if (!item.full_name || repoMap.has(item.full_name)) continue;
        repoMap.set(item.full_name, {
          id: String(item.id),
          fullName: item.full_name,
          url: item.html_url,
          description: (item.description || '').trim(),
          stars: Number(item.stargazers_count || 0),
          forks: Number(item.forks_count || 0),
          language: item.language || '',
          topics: Array.isArray(item.topics) ? item.topics.slice(0, 4) : [],
          createdAt: item.created_at ? Date.parse(item.created_at) : Date.now(),
          pushedAt: item.pushed_at ? Date.parse(item.pushed_at) : Date.now(),
        });
      }
    } catch {
      // Try next query
    }
  }

  const repos = Array.from(repoMap.values())
    .sort((a, b) => {
      // Favor newly created explosive repos alongside huge active repos
      const aRecentBoost = Date.now() - a.createdAt < 35 * 86_400_000 ? 2.8 : 1;
      const bRecentBoost = Date.now() - b.createdAt < 35 * 86_400_000 ? 2.8 : 1;
      return b.stars * bRecentBoost - a.stars * aRecentBoost;
    })
    .slice(0, 14);

  if (!repos.length) return { count: 0 };

  const db = getDb();
  const findExisting = db.prepare('SELECT description_zh FROM github_trending WHERE id = ?');
  const upsert = db.prepare(`
    INSERT OR REPLACE INTO github_trending
      (id, full_name, url, description, description_zh, stars, forks, language, topics_json, created_at, pushed_at, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = Date.now();
  for (const repo of repos) {
    const existing = findExisting.get(repo.id);
    const existingZh = existing?.description_zh || '';
    const hasChinese = /[\u4e00-\u9fff]/.test(existingZh);
    let descZh = hasChinese ? existingZh : '';
    if (!descZh && repo.description && settings.auto_translate === 'true') {
      try {
        descZh = await translateText(repo.description, settings);
      } catch {
        descZh = '';
      }
    }

    upsert.run(
      repo.id,
      repo.fullName,
      repo.url,
      repo.description,
      descZh,
      repo.stars,
      repo.forks,
      repo.language,
      JSON.stringify(repo.topics),
      repo.createdAt,
      repo.pushedAt,
      now
    );
  }

  // Keep only latest 20 entries
  db.prepare(`
    DELETE FROM github_trending
    WHERE id NOT IN (
      SELECT id FROM github_trending ORDER BY fetched_at DESC, stars DESC LIMIT 20
    )
  `).run();

  return { count: repos.length };
}

export function getGithubTrendingList(limit = 10) {
  const rows = getDb()
    .prepare('SELECT * FROM github_trending ORDER BY fetched_at DESC, stars DESC LIMIT ?')
    .all(limit);

  return rows.map((r) => {
    let topics = [];
    try {
      topics = JSON.parse(r.topics_json || '[]');
    } catch {
      topics = [];
    }
    return {
      id: r.id,
      fullName: r.full_name,
      url: r.url,
      description: r.description || '',
      descriptionZh: r.description_zh || r.description || '',
      stars: r.stars || 0,
      forks: r.forks || 0,
      language: r.language || '',
      topics,
      createdAt: r.created_at,
      pushedAt: r.pushed_at,
      isNewRising: Date.now() - (r.created_at || 0) < 35 * 86_400_000,
    };
  });
}

function parseReadmeSections(md = '') {
  // Strip HTML comments, badges, images, and giant code fences
  let cleaned = String(md)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/```[\s\S]*?```/g, '\n[代码示例已省略，可查看原仓库]\n')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[!\[[^\]]*\]\([^)]+\)\]\([^)]+\)/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '');

  const lines = cleaned.split(/\r?\n/);
  const blocks = [];
  let buf = [];

  const flush = () => {
    if (!buf.length) return;
    const text = buf
      .join(' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    buf = [];
    if (text.length >= 20 && !/^https?:\/\/\S+$/.test(text)) {
      blocks.push({ type: 'paragraph', text: text.slice(0, 500) });
    }
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      flush();
      const h = line
        .replace(/^#{1,3}\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`#]/g, '')
        .trim();
      if (h.length >= 2 && h.length <= 120) {
        blocks.push({ type: 'heading', text: h });
      }
      continue;
    }
    if (/^[-*+]\s+/.test(line)) {
      flush();
      const item = line
        .replace(/^[-*+]\s+/, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/[*_`]/g, '')
        .trim();
      if (item.length >= 12) {
        blocks.push({ type: 'list', text: item.slice(0, 320) });
      }
      continue;
    }
    buf.push(line);
    if (blocks.length >= 26) break;
  }
  flush();
  return blocks.slice(0, 24);
}

const repoReaderMemCache = new Map();

export async function getGithubRepoReader(fullName) {
  const cleanName = String(fullName || '').trim();
  if (!cleanName || !cleanName.includes('/')) {
    throw new Error('无效的 GitHub 仓库名');
  }

  if (repoReaderMemCache.has(cleanName)) {
    return repoReaderMemCache.get(cleanName);
  }

  const settings = getSettings();
  const db = getDb();
  const dbRepo = db
    .prepare('SELECT * FROM github_trending WHERE full_name = ?')
    .get(cleanName);

  const repoMeta = dbRepo
    ? {
        id: dbRepo.id,
        fullName: dbRepo.full_name,
        url: dbRepo.url,
        description: dbRepo.description || '',
        descriptionZh: polishExistingChinese(dbRepo.description_zh || dbRepo.description || ''),
        stars: dbRepo.stars || 0,
        forks: dbRepo.forks || 0,
        language: dbRepo.language || '',
      }
    : {
        id: cleanName,
        fullName: cleanName,
        url: `https://github.com/${cleanName}`,
        description: '',
        descriptionZh: '',
        stars: 0,
        forks: 0,
        language: '',
      };

  // Fetch README markdown from GitHub raw (try main / master / HEAD)
  let rawMd = '';
  for (const branch of ['HEAD', 'main', 'master']) {
    try {
      const res = await smartFetch(
        `https://raw.githubusercontent.com/${cleanName}/${branch}/README.md`,
        { timeoutMs: 10_000, accept: 'text/plain' },
        settings
      );
      if (res.ok) {
        rawMd = await res.text();
        break;
      }
    } catch {
      // try next branch
    }
  }

  const blocks = rawMd ? parseReadmeSections(rawMd) : [];
  const translatedBlocks = [];

  for (const b of blocks.slice(0, 18)) {
    try {
      const zh = await translateText(b.text, settings, { preferFree: true });
      translatedBlocks.push({
        type: b.type,
        text: b.text,
        textZh: zh ? polishExistingChinese(zh) : b.text,
      });
    } catch {
      translatedBlocks.push({ ...b, textZh: b.text });
    }
  }

  // Generate crisp 3-part natural Chinese interpretation (Claude if enabled, builtin fallback otherwise)
  let interpretation = null;
  if (hasUsableLlmConfig(settings)) {
    try {
      const excerpt = translatedBlocks
        .slice(0, 10)
        .map((b) => b.textZh)
        .join('\n')
        .slice(0, 1600);
      const llmText = await callLlmChat(
        [
          {
            role: 'system',
            content: '你是懂 AI 开源生态的中文技术顾问，用自然短句大白话介绍开源项目，绝不说翻译腔和套话。',
          },
          {
            role: 'user',
            content: `请用 150-220 字大白话介绍这个 GitHub 飙升 AI 项目，严格分 3 段：\n**它是干嘛的**：一句话说清解决什么问题。\n**为什么突然火了**：核心亮点和实用价值在哪。\n**适合谁用**：普通用户 / 开发者要不要试。\n\n项目：${repoMeta.fullName}（★${repoMeta.stars} · ${repoMeta.language}）\n简介：${repoMeta.descriptionZh || repoMeta.description}\nREADME 节选：\n${excerpt}`,
          },
        ],
        settings,
        { temperature: 0.3, maxTokens: 4096, reasoningEffort: 'low' }
      );
      if (llmText) {
        interpretation = { mode: 'llm', text: llmText, model: settings.llm_model };
      }
    } catch {
      // fall back below
    }
  }

  if (!interpretation) {
    interpretation = {
      mode: 'builtin',
      essence: `${repoMeta.fullName} 是近期在 GitHub 飙升的开源项目（已获 ${repoMeta.stars} Star），核心定位：${repoMeta.descriptionZh || repoMeta.description || 'AI 开源工具'}。`,
      behind:
        '这类短时间内星标暴涨的仓库，通常切中了当前开发者或 AI 用户的真实痛点，往往比大厂官方工具更轻快、上手更快。',
      action:
        repoMeta.language
          ? `基于 ${repoMeta.language} 构建，适合开发者或爱折腾 AI 工具的人了解思路或本地试用。`
          : '适合关注 AI 新工具的读者了解方向，有兴趣可以点右上角查看原仓库代码。',
    };
  }

  const result = {
    repo: repoMeta,
    blocks: translatedBlocks,
    interpretation,
    fetchedAt: Date.now(),
  };

  repoReaderMemCache.set(cleanName, result);
  return result;
}
