import React, { useState } from 'react';
import {
  Flame,
  Sparkles,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Settings,
  ArrowUp,
  Layers,
  BookOpen,
} from 'lucide-react';
import { formatRelativeTime, getGoogleTranslateUrl, SIGNAL_META, TOPIC_META } from '../utils.js';

export default function HeroHeadlines({
  headlines = [],
  latestBriefing,
  displayLang,
  openMode = 'reader',
  llmEnabled,
  generatingBriefing,
  briefingError,
  onGenerateBriefing,
  onOpenLlmSettings,
  onOpenReader,
  onOpenArticle,
  onSelectEntity,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState('headlines'); // 'headlines' | 'briefing'

  if (!headlines.length && !latestBriefing) return null;

  const getTitle = (item) => {
    if (displayLang === 'original') return item.title;
    return item.titleZh || item.title;
  };

  const getSummary = (item) => {
    if (displayLang === 'original') return item.summary;
    return item.summaryZh || item.summary;
  };

  const handleOpen = (e, item) => {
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

  const lead = headlines[0];
  const secondary = headlines.slice(1, 5);

  return (
    <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-[#101725]">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-2xs">
            <Flame className="h-3.5 w-3.5" />
          </div>
          <h2 className="text-xs font-bold tracking-wide text-slate-900 uppercase dark:text-slate-100">
            今日必看重磅 Top {headlines.length}
          </h2>
          <span className="hidden text-[11px] text-slate-400 sm:inline">
            · 已按信号强度自动分级并合并多源重复报道
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] dark:bg-slate-800/90">
            <button
              onClick={() => {
                setTab('headlines');
                setCollapsed(false);
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'headlines'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              🔥 重磅焦点
            </button>
            <button
              onClick={() => {
                setTab('briefing');
                setCollapsed(false);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'briefing'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              <Sparkles className="h-3 w-3 text-sky-500" />
              AI 晨报
            </button>
          </div>

          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            title={collapsed ? '展开' : '收起'}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Headlines Bento Grid */}
      {!collapsed && tab === 'headlines' && lead && (
        <div className="grid grid-cols-1 divide-y divide-slate-100 lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-slate-800/80">
          {/* #1 Lead Story */}
          <div className="relative flex flex-col justify-between bg-gradient-to-br from-slate-50/90 via-white to-sky-50/30 p-4 lg:col-span-5 dark:from-slate-900/60 dark:via-[#101725] dark:to-sky-950/20">
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${SIGNAL_META[lead.signalTier]?.cls || SIGNAL_META.S.cls}`}>
                  {lead.signalTier === 'S' ? '🔥 S 级头条' : '📢 重点焦点'}
                </span>
                {lead.related?.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <Layers className="h-2.5 w-2.5" />
                    {lead.related.length + 1} 家信源共振
                  </span>
                )}
                {(lead.entities || []).slice(0, 2).map((ent) => (
                  <button
                    key={ent}
                    onClick={() => onSelectEntity?.(ent)}
                    className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-sky-100 hover:text-sky-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
                  >
                    #{ent}
                  </button>
                ))}
              </div>

              <a
                href={getHref(lead)}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => handleOpen(e, lead)}
                className="group block"
              >
                <h3 className="text-base leading-snug font-bold text-slate-900 transition group-hover:text-sky-600 dark:text-white dark:group-hover:text-sky-400">
                  {getTitle(lead)}
                </h3>
                {displayLang === 'bilingual' && lead.lang === 'en' && lead.titleZh && lead.titleZh !== lead.title && (
                  <p className="mt-1 line-clamp-1 text-xs text-slate-400">{lead.title}</p>
                )}
              </a>

              {getSummary(lead) && (
                <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {getSummary(lead)}
                </p>
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/60 pt-2.5 text-[11px] dark:border-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">{lead.sourceName}</span>
                <span>·</span>
                <span>{formatRelativeTime(lead.publishedAt)}</span>
                {lead.score > 0 && (
                  <span className="inline-flex items-center font-semibold text-amber-600 dark:text-amber-400">
                    · <ArrowUp className="h-3 w-3" />
                    {lead.score}
                  </span>
                )}
              </div>
              {lead.lang === 'en' && (
                <button
                  onClick={() => {
                    onOpenArticle?.(lead);
                    onOpenReader?.(lead);
                  }}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500"
                >
                  <BookOpen className="h-3 w-3" />
                  中文精读
                </button>
              )}
            </div>
          </div>

          {/* #2-#5 Grid */}
          <div className="grid grid-cols-1 divide-y divide-slate-100 sm:grid-cols-2 sm:divide-y-0 lg:col-span-7 dark:divide-slate-800/80">
            {secondary.map((item, idx) => {
              const firstTopic = item.topics?.[0] ? TOPIC_META[item.topics[0]] : null;
              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between p-3.5 transition hover:bg-slate-50/80 dark:hover:bg-slate-900/40 ${
                    idx < 2 ? 'sm:border-b sm:border-slate-100 dark:sm:border-slate-800/80' : ''
                  } ${idx % 2 === 0 ? 'sm:border-r sm:border-slate-100 dark:sm:border-slate-800/80' : ''}`}
                >
                  <div>
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.2 text-[10px] font-bold ${
                          SIGNAL_META[item.signalTier]?.cls || SIGNAL_META.A.cls
                        }`}
                      >
                        {item.signalTier}
                      </span>
                      {firstTopic && (
                        <span className={`rounded px-1.5 py-0.2 text-[10px] font-medium ${firstTopic.color}`}>
                          {firstTopic.emoji} {firstTopic.label}
                        </span>
                      )}
                      {item.related?.length > 0 && (
                        <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          +{item.related.length} 关联
                        </span>
                      )}
                    </div>

                    <a
                      href={getHref(item)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => handleOpen(e, item)}
                      className="group block"
                    >
                      <h4 className="line-clamp-2 text-[13px] leading-snug font-semibold text-slate-800 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                        {getTitle(item)}
                      </h4>
                    </a>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                    <div className="truncate">
                      <span className="font-medium text-slate-600 dark:text-slate-300">{item.sourceName}</span>
                      <span> · {formatRelativeTime(item.publishedAt, true)}</span>
                    </div>
                    {item.score > 0 && (
                      <span className="shrink-0 font-semibold text-amber-600 dark:text-amber-400">
                        ▲ {item.score}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* AI Executive Briefing Tab */}
      {!collapsed && tab === 'briefing' && (
        <div className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {latestBriefing ? (
                <span>
                  上次生成：{formatRelativeTime(latestBriefing.created_at)}（基于 {latestBriefing.article_count} 条热点 · 模型 {latestBriefing.model}）
                </span>
              ) : (
                <span>用大模型将过去 24 小时全球 AI 圈核心动态浓缩为 1 分钟中文主编晨报</span>
              )}
            </div>
            {!llmEnabled ? (
              <button
                onClick={onOpenLlmSettings}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 dark:bg-sky-500 dark:hover:bg-sky-400"
              >
                <Settings className="h-3.5 w-3.5" />
                配置大模型 API 开启晨报
              </button>
            ) : (
              <button
                onClick={onGenerateBriefing}
                disabled={generatingBriefing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generatingBriefing ? 'animate-spin' : ''}`} />
                {generatingBriefing ? '正在生成 AI 晨报…' : '立即生成最新 AI 晨报'}
              </button>
            )}
          </div>

          {briefingError && (
            <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
              {briefingError}
            </div>
          )}

          {latestBriefing ? (
            <div className="rounded-xl bg-slate-50 p-4 text-sm leading-7 whitespace-pre-wrap text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
              {latestBriefing.content}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              尚未生成 AI 主编晨报。支持 DeepSeek / OpenAI / Gemini / 硅基流动 / 本地 Ollama，配置后一键生成。
            </div>
          )}
        </div>
      )}
    </section>
  );
}
