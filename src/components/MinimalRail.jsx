import React, { useState } from 'react';
import { ChevronRight } from 'lucide-react';

export default function MinimalRail({
  trendingEntities = [],
  leaderboardMini = null,
  activeEntity = '',
  onSelectEntity,
  onOpenLeaderboard,
}) {
  const [lbTab, setLbTab] = useState('overall');
  const models =
    lbTab === 'open'
      ? leaderboardMini?.topOpen || []
      : leaderboardMini?.topOverall || [];

  return (
    <aside className="space-y-8">
      {/* 1. Quiet Focus Entities */}
      {trendingEntities.length > 0 && (
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[12px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
              焦点厂商
            </h3>
            {activeEntity && (
              <button
                onClick={() => onSelectEntity('')}
                className="text-[11px] text-sky-600 hover:underline dark:text-sky-400"
              >
                清除
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {trendingEntities.slice(0, 10).map((ent) => {
              const active = activeEntity === ent.name;
              return (
                <button
                  key={ent.name}
                  onClick={() => onSelectEntity(active ? '' : ent.name)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-white'
                      : 'bg-slate-100/90 text-slate-700 hover:bg-slate-200/80 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {ent.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Clean LLM Top 5 */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
            大模型 Top 5
          </h3>
          <div className="flex items-center gap-2 text-[11px]">
            <button
              onClick={() => setLbTab('overall')}
              className={`font-medium transition ${
                lbTab === 'overall'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              综合
            </button>
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <button
              onClick={() => setLbTab('open')}
              className={`font-medium transition ${
                lbTab === 'open'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
              }`}
            >
              开源
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100 border-t border-b border-slate-100 dark:divide-slate-800/70 dark:border-slate-800/70">
          {models.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-4 shrink-0 text-[11px] font-semibold text-slate-400 tabular-nums">
                  {m.rank}
                </span>
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {m.shortName || m.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">{m.creator}</div>
                </div>
              </div>
              <span className="shrink-0 text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                {m.intelligenceIndex?.toFixed(1)}
              </span>
            </div>
          ))}
          {models.length === 0 && (
            <div className="py-4 text-xs text-slate-400">正在加载榜单…</div>
          )}
        </div>

        <button
          onClick={onOpenLeaderboard}
          className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-sky-600 transition hover:text-sky-500 dark:text-sky-400"
        >
          查看完整榜单
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
