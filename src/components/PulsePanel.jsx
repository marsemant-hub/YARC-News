import React, { useState } from 'react';
import {
  Sparkles,
  Flame,
  BookOpen,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ExternalLink,
  Settings,
} from 'lucide-react';
import { formatRelativeTime, getGoogleTranslateUrl } from '../utils.js';

export default function PulsePanel({
  pulse,
  displayLang,
  openMode = 'reader',
  llmEnabled,
  onGenerateBriefing,
  generatingBriefing,
  briefingError,
  onOpenLlmSettings,
  onOpenArticle,
  onOpenReader,
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [tab, setTab] = useState('pulse'); // 'pulse' | 'briefing'

  if (!pulse) return null;
  const { topStories = [], topPapers = [], topCommunity = [], latestBriefing } = pulse;
  const hasAny = topStories.length > 0 || topPapers.length > 0 || topCommunity.length > 0;
  if (!hasAny) return null;

  const getTitle = (item) => {
    if (displayLang === 'original') return item.title;
    return item.titleZh || item.title;
  };

  const getItemHref = (item) => {
    if (item.lang === 'en' && openMode === 'google_translate') {
      return getGoogleTranslateUrl(item.url);
    }
    return item.url;
  };

  const handleItemClick = (e, item) => {
    onOpenArticle?.(item);
    if (item.lang === 'en' && openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(item);
    }
  };

  return (
    <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-slate-800/90 dark:bg-[#111827]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:bg-sky-400/15 dark:text-sky-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              今日全球 AI 情报脉搏
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              自动汇总过去 24-36 小时最高热度的动态、论文与社区讨论
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800/90">
            <button
              onClick={() => {
                setTab('pulse');
                setCollapsed(false);
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'pulse'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              热点速览
            </button>
            <button
              onClick={() => {
                setTab('briefing');
                setCollapsed(false);
              }}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition ${
                tab === 'briefing'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3 text-sky-500" />
              AI 晨报
            </button>
          </div>

          <button
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
            title={collapsed ? '展开' : '收起'}
          >
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {!collapsed && tab === 'pulse' && (
        <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0 dark:divide-slate-800/80">
          {/* Top Stories */}
          <div className="p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              <Flame className="h-3.5 w-3.5" />
              焦点资讯
            </div>
            <ul className="space-y-2.5">
              {topStories.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <a
                    href={getItemHref(item)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => handleItemClick(e, item)}
                    className="group block"
                  >
                    <p className="line-clamp-2 text-xs leading-relaxed font-medium text-slate-800 transition group-hover:text-sky-600 dark:text-slate-200 dark:group-hover:text-sky-400">
                      {getTitle(item)}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      <span>{item.sourceName}</span>
                      <span>·</span>
                      <span>{formatRelativeTime(item.publishedAt)}</span>
                    </div>
                  </a>
                </li>
              ))}
              {!topStories.length && (
                <li className="text-xs text-slate-400">同步中，暂无近 24 小时焦点</li>
              )}
            </ul>
          </div>

          {/* Top Papers */}
          <div className="p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <BookOpen className="h-3.5 w-3.5" />
              前沿高赞论文
            </div>
            <ul className="space-y-2.5">
              {topPapers.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <a
                    href={getItemHref(item)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => handleItemClick(e, item)}
                    className="group block"
                  >
                    <p className="line-clamp-2 text-xs leading-relaxed font-medium text-slate-800 transition group-hover:text-amber-600 dark:text-slate-200 dark:group-hover:text-amber-400">
                      {getTitle(item)}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      <span>{item.sourceName}</span>
                      {item.score > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-amber-600 dark:text-amber-400">
                            ▲ {item.score}
                          </span>
                        </>
                      )}
                    </div>
                  </a>
                </li>
              ))}
              {!topPapers.length && (
                <li className="text-xs text-slate-400">暂无论文数据</li>
              )}
            </ul>
          </div>

          {/* Top Community */}
          <div className="p-4">
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <MessageSquare className="h-3.5 w-3.5" />
              开源与社区热议
            </div>
            <ul className="space-y-2.5">
              {topCommunity.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <a
                    href={getItemHref(item)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => handleItemClick(e, item)}
                    className="group block"
                  >
                    <p className="line-clamp-2 text-xs leading-relaxed font-medium text-slate-800 transition group-hover:text-emerald-600 dark:text-slate-200 dark:group-hover:text-emerald-400">
                      {getTitle(item)}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                      <span>{item.sourceName}</span>
                      {item.score > 0 && (
                        <>
                          <span>·</span>
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">
                            ▲ {item.score}
                          </span>
                        </>
                      )}
                      {item.commentsCount > 0 && <span>· {item.commentsCount} 评</span>}
                    </div>
                  </a>
                </li>
              ))}
              {!topCommunity.length && (
                <li className="text-xs text-slate-400">暂无社区热议</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {!collapsed && tab === 'briefing' && (
        <div className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {latestBriefing ? (
                <span>
                  上次生成：{formatRelativeTime(latestBriefing.created_at)}（基于 {latestBriefing.article_count} 条热点 · 模型 {latestBriefing.model}）
                </span>
              ) : (
                <span>使用大模型将今日全球 25 条核心 AI 动态浓缩为 1 分钟中文晨报</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {!llmEnabled ? (
                <button
                  onClick={onOpenLlmSettings}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-700 dark:bg-sky-500 dark:hover:bg-sky-400"
                >
                  <Settings className="h-3.5 w-3.5" />
                  配置大模型 API 开启晨报
                </button>
              ) : (
                <button
                  onClick={onGenerateBriefing}
                  disabled={generatingBriefing}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${generatingBriefing ? 'animate-spin' : ''}`} />
                  {generatingBriefing ? '正在生成 AI 晨报…' : '立即生成最新 AI 晨报'}
                </button>
              )}
            </div>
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
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              尚未生成 AI 深度晨报。{llmEnabled ? '点击上方按钮即可生成今日精简晨报。' : '支持 DeepSeek / OpenAI / Gemini / 本地 Ollama，配置 API Key 即可一键生成。'}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
