import { smartFetch } from './httpClient.js';
import { getDb, getSettings } from './db.js';
import { translateText } from './translator.js';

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
