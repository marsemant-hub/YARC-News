import React, { useState } from 'react';
import { Sparkles, RefreshCw, Settings, X } from 'lucide-react';
import { formatRelativeTime, getGoogleTranslateUrl } from '../utils.js';

export default function TopThreeHeadlines({
  headlines = [],
  latestBriefing,
  openMode = 'reader',
  showEnSubtitle = false,
  llmEnabled,
  generatingBriefing,
  briefingError,
  onGenerateBriefing,
  onOpenLlmSettings,
  onOpenReader,
  onOpenArticle,
}) {
  const [showBriefing, setShowBriefing] = useState(false);

  const top3 = headlines.slice(0, 3);
  if (!top3.length) return null;

  const handleClick = (e, item) => {
    onOpenArticle?.(item);
    if (item.lang === 'en' && openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(item);
    }
  };

  const getHref = (item) =>
    item.lang === 'en' && openMode === 'google_translate'
      ? getGoogleTranslateUrl(item.url)
      : item.url;

  return (
    <section className="mb-8">
      {/* Quiet Section Header */}
      <div className="mb-3.5 flex items-center justify-between">
        <h2 className="text-[13px] font-semibold tracking-wide text-slate-500 dark:text-slate-400">
          今日必看
        </h2>
        <button
          onClick={() => setShowBriefing((s) => !s)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
        >
          <Sparkles className="h-3.5 w-3.5 text-sky-500" />
          {showBriefing ? '收起 AI 晨报' : 'AI 晨报'}
        </button>
      </div>

      {/* Optional Inline AI Briefing Drawer */}
      {showBriefing && (
        <div className="mb-5 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-[#111722]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {latestBriefing
                ? `AI 晨报 · 更新于 ${formatRelativeTime(latestBriefing.created_at)}（基于 ${latestBriefing.article_count} 条热点）`
                : '使用大模型将过去 24 小时全球 AI 动态浓缩为 1 分钟中文晨报'}
            </div>
            <div className="flex items-center gap-2">
              {!llmEnabled ? (
                <button
                  onClick={onOpenLlmSettings}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 dark:bg-sky-500 dark:hover:bg-sky-400"
                >
                  <Settings className="h-3.5 w-3.5" />
                  配置大模型 API
                </button>
              ) : (
                <button
                  onClick={onGenerateBriefing}
                  disabled={generatingBriefing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${generatingBriefing ? 'animate-spin' : ''}`} />
                  {generatingBriefing ? '生成中…' : '重新生成晨报'}
                </button>
              )}
              <button
                onClick={() => setShowBriefing(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {briefingError && (
            <div className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
              {briefingError}
            </div>
          )}

          {latestBriefing ? (
            <div className="text-sm leading-7 whitespace-pre-wrap text-slate-700 dark:text-slate-200">
              {latestBriefing.content}
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              尚未生成晨报。支持 DeepSeek / OpenAI / Gemini / 硅基流动 / 本地 Ollama。
            </p>
          )}
        </div>
      )}

      {/* 3 Clean Airy Headline Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {top3.map((item) => {
          const title = item.titleZh || item.title;
          const summary = item.summaryZh || item.summary;
          const mainEntity = item.entities?.[0];
          const relatedCount = item.related?.length || 0;

          return (
            <a
              key={item.id}
              href={getHref(item)}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => handleClick(e, item)}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 transition hover:border-slate-300 hover:shadow-xs dark:border-slate-800/90 dark:bg-[#111722] dark:hover:border-slate-700"
            >
              <div>
                {/* Minimal single-line eyebrow */}
                <div className="mb-2.5 flex items-center justify-between gap-2 text-[12px] text-slate-400 dark:text-slate-500">
                  <div className="flex items-center gap-1.5 truncate">
                    {item.signalTier === 'S' && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" title="重磅情报" />
                    )}
                    <span className="font-medium text-slate-600 dark:text-slate-300">
                      {mainEntity || item.sourceName}
                    </span>
                    <span>·</span>
                    <span>{formatRelativeTime(item.publishedAt)}</span>
                  </div>
                  {relatedCount > 0 && (
                    <span className="shrink-0 text-[11px] text-sky-600 dark:text-sky-400">
                      {relatedCount + 1} 家报道
                    </span>
                  )}
                </div>

                {/* Crisp Headline */}
                <h3 className="line-clamp-2 text-[15.5px] leading-[1.45] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                  {title}
                </h3>

                {showEnSubtitle && item.lang === 'en' && item.titleZh && item.titleZh !== item.title && (
                  <p className="mt-1 line-clamp-1 text-xs text-slate-400">{item.title}</p>
                )}

                {/* Concise 2-line Chinese takeaway */}
                {summary && (
                  <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {summary}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                <span>{item.sourceName}</span>
                {item.score > 0 && <span className="tabular-nums">▲ {item.score}</span>}
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
