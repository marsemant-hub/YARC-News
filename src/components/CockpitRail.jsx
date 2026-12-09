import React, { useState } from 'react';
import {
  TrendingUp,
  Star,
  BookOpen,
  ExternalLink,
  ArrowUp,
  X,
  Code2,
  Trophy,
  ChevronRight,
} from 'lucide-react';
import { formatStarCount, getGoogleTranslateUrl } from '../utils.js';

export default function CockpitRail({
  trendingEntities = [],
  githubTrending = [],
  topPapers = [],
  leaderboardMini = null,
  activeEntity = '',
  displayLang = 'bilingual',
  openMode = 'reader',
  onSelectEntity,
  onOpenReader,
  onOpenArticle,
  onOpenLeaderboard,
}) {
  const [lbTab, setLbTab] = useState('overall'); // 'overall' | 'open'
  const maxEntityCount = Math.max(1, ...trendingEntities.map((e) => e.count));
  const miniModels =
    lbTab === 'open' ? leaderboardMini?.topOpen || [] : leaderboardMini?.topOverall || [];

  return (
    <aside className="space-y-4">
      {/* 0. Mini Global LLM Leaderboard Top 5 */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            全球大模型 Top 5
          </div>
          <div className="inline-flex rounded-md bg-slate-100 p-0.5 text-[10px] dark:bg-slate-800">
            <button
              onClick={() => setLbTab('overall')}
              className={`rounded px-1.5 py-0.5 font-medium transition ${
                lbTab === 'overall'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              综合
            </button>
            <button
              onClick={() => setLbTab('open')}
              className={`rounded px-1.5 py-0.5 font-medium transition ${
                lbTab === 'open'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              开源
            </button>
          </div>
        </div>

        {miniModels.length === 0 ? (
          <p className="py-2 text-center text-[11px] text-slate-400">正在同步最新大模型榜单…</p>
        ) : (
          <div className="space-y-2">
            {miniModels.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                      m.rank === 1
                        ? 'bg-amber-500 text-white'
                        : m.rank === 2
                        ? 'bg-slate-400 text-white'
                        : m.rank === 3
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {m.rank}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {m.shortName || m.name}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <span
                        className="inline-block h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: m.creatorColor }}
                      />
                      <span className="truncate">{m.creator}</span>
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-bold text-sky-700 tabular-nums dark:bg-sky-500/15 dark:text-sky-300">
                  {m.intelligenceIndex?.toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        )}

        <button
          onClick={onOpenLeaderboard}
          className="mt-3 flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-amber-500/40 dark:hover:text-amber-300"
        >
          查看完整多维大模型排行榜
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* 1. 7-Day AI Giants & Entity Heat Radar */}
      {trendingEntities.length > 0 && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <TrendingUp className="h-3.5 w-3.5 text-sky-500" />
              7日巨头与热词风向榜
            </div>
            {activeEntity && (
              <button
                onClick={() => onSelectEntity('')}
                className="inline-flex items-center gap-0.5 text-[11px] text-sky-600 hover:underline dark:text-sky-400"
              >
                清除 <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="space-y-2">
            {trendingEntities.slice(0, 9).map((ent) => {
              const pct = Math.max(12, Math.round((ent.count / maxEntityCount) * 100));
              const active = activeEntity === ent.name;
              return (
                <button
                  key={ent.name}
                  onClick={() => onSelectEntity(active ? '' : ent.name)}
                  className={`group block w-full rounded-lg px-2 py-1.5 text-left transition ${
                    active
                      ? 'bg-sky-50 ring-1 ring-sky-400/50 dark:bg-sky-500/15'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span
                      className={`font-semibold ${
                        active
                          ? 'text-sky-700 dark:text-sky-300'
                          : 'text-slate-700 group-hover:text-sky-600 dark:text-slate-200 dark:group-hover:text-sky-400'
                      }`}
                    >
                      {ent.name}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                      {ent.count} 篇
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        active
                          ? 'bg-sky-500'
                          : 'bg-gradient-to-r from-sky-500/75 to-indigo-500/75 group-hover:from-sky-500 group-hover:to-indigo-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. GitHub AI Rising Repos */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <Code2 className="h-3.5 w-3.5 text-emerald-500" />
            GitHub AI 飙升开源榜
          </div>
          <a
            href="https://github.com/trending"
            target="_blank"
            rel="noreferrer"
            className="text-[11px] text-slate-400 hover:text-sky-500"
          >
            GitHub ↗
          </a>
        </div>

        {githubTrending.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-400">
            后台正在抓取 GitHub AI 飙升项目…
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {githubTrending.slice(0, 8).map((repo) => (
              <a
                key={repo.id}
                href={repo.url}
                target="_blank"
                rel="noreferrer"
                className="group block py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-mono text-xs font-semibold text-slate-800 group-hover:text-emerald-600 dark:text-slate-100 dark:group-hover:text-emerald-400">
                      {repo.fullName}
                    </span>
                    {repo.isNewRising && (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0.2 text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                        NEW
                      </span>
                    )}
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                    <Star className="h-3 w-3 fill-current" />
                    {formatStarCount(repo.stars)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {displayLang === 'original' ? repo.description : repo.descriptionZh || repo.description}
                </p>
                {repo.language && (
                  <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                    <span>{repo.language}</span>
                    <ExternalLink className="h-2.5 w-2.5 opacity-0 transition group-hover:opacity-100" />
                  </div>
                )}
              </a>
            ))}
          </div>
        )}
      </div>

      {/* 3. Top HF Daily Papers */}
      {topPapers.length > 0 && (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-3.5 w-3.5 text-amber-500" />
              高赞前沿论文速递
            </div>
            <span className="text-[10px] text-slate-400">HF Papers</span>
          </div>

          <div className="space-y-2.5">
            {topPapers.slice(0, 5).map((paper) => (
              <a
                key={paper.id}
                href={openMode === 'google_translate' ? getGoogleTranslateUrl(paper.url) : paper.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => {
                  onOpenArticle?.(paper);
                  if (openMode === 'reader' && onOpenReader) {
                    e.preventDefault();
                    onOpenReader(paper);
                  }
                }}
                className="group block rounded-lg p-1.5 -mx-1.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <p className="line-clamp-2 text-xs leading-snug font-medium text-slate-800 group-hover:text-amber-600 dark:text-slate-200 dark:group-hover:text-amber-400">
                  {displayLang === 'original' ? paper.title : paper.titleZh || paper.title}
                </p>
                <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                  <span>{paper.sourceName}</span>
                  {paper.score > 0 && (
                    <span className="inline-flex items-center font-semibold text-amber-600 dark:text-amber-400">
                      <ArrowUp className="h-2.5 w-2.5" />
                      {paper.score} 赞
                    </span>
                  )}
                </div>
              </a>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
