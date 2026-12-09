import React, { useCallback, useEffect, useState } from 'react';
import {
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  ChevronRight,
  Star,
  Trophy,
  ArrowRight,
  Settings,
} from 'lucide-react';
import {
  apiFetch,
  formatClockTime,
  formatRelativeTime,
  formatStarCount,
  getGoogleTranslateUrl,
} from '../utils.js';
import MarkdownBlock from './MarkdownBlock.jsx';
import InteractiveBriefingBlock from './InteractiveBriefingBlock.jsx';

const SECTION_THEMES = {
  core: {
    card: 'border-rose-200/80 bg-rose-50/45 dark:border-rose-500/25 dark:bg-rose-500/[0.06]',
    badge: 'bg-rose-500/15 text-rose-600 dark:bg-rose-500/25 dark:text-rose-300',
    title: 'text-rose-950 dark:text-rose-100',
    numText: 'text-rose-400/80 dark:text-rose-400/60',
    divider: 'divide-rose-200/50 dark:divide-rose-500/15',
  },
  product: {
    card: 'border-sky-200/80 bg-sky-50/45 dark:border-sky-500/25 dark:bg-sky-500/[0.06]',
    badge: 'bg-sky-500/15 text-sky-700 dark:bg-sky-500/25 dark:text-sky-300',
    title: 'text-sky-950 dark:text-sky-100',
    numText: 'text-sky-400/80 dark:text-sky-400/60',
    divider: 'divide-sky-200/50 dark:divide-sky-500/15',
  },
  industry: {
    card: 'border-amber-200/80 bg-amber-50/45 dark:border-amber-500/25 dark:bg-amber-500/[0.06]',
    badge: 'bg-amber-500/15 text-amber-700 dark:bg-amber-500/25 dark:text-amber-300',
    title: 'text-amber-950 dark:text-amber-100',
    numText: 'text-amber-500/80 dark:text-amber-400/60',
    divider: 'divide-amber-200/50 dark:divide-amber-500/15',
  },
  papers: {
    card: 'border-violet-200/80 bg-violet-50/45 dark:border-violet-500/25 dark:bg-violet-500/[0.06]',
    badge: 'bg-violet-500/15 text-violet-700 dark:bg-violet-500/25 dark:text-violet-300',
    title: 'text-violet-950 dark:text-violet-100',
    numText: 'text-violet-400/80 dark:text-violet-400/60',
    divider: 'divide-violet-200/50 dark:divide-violet-500/15',
  },
  opensource: {
    card: 'border-emerald-200/80 bg-emerald-50/45 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]',
    badge: 'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300',
    title: 'text-emerald-950 dark:text-emerald-100',
    numText: 'text-emerald-500/80 dark:text-emerald-400/60',
    divider: 'divide-emerald-200/50 dark:divide-emerald-500/15',
  },
};

export default function BriefingView({
  openMode = 'reader',
  pureMode = false,
  llmEnabled = false,
  onOpenReader,
  onOpenRepo,
  onOpenArticle,
  onOpenFeed,
  onOpenLeaderboard,
  onOpenOpenSource,
  onOpenLlmSettings,
  refreshSignal = 0,
}) {
  const [windowHours, setWindowHours] = useState(24);
  const [briefing, setBriefing] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [generatingLlm, setGeneratingLlm] = useState(false);
  const [llmError, setLlmError] = useState('');

  const loadBriefing = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch(`/api/briefing?hours=${windowHours}`);
      setBriefing(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [windowHours]);

  useEffect(() => {
    loadBriefing();
  }, [loadBriefing, refreshSignal]);

  const handleCopy = async () => {
    if (!briefing?.copyableMarkdown) return;
    try {
      await navigator.clipboard.writeText(briefing.copyableMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleGenerateLlm = async () => {
    if (!llmEnabled) {
      onOpenLlmSettings?.();
      return;
    }
    setGeneratingLlm(true);
    setLlmError('');
    try {
      const res = await apiFetch('/api/briefing/generate', { method: 'POST' });
      setBriefing((prev) => (prev ? { ...prev, llmBriefing: res.briefing } : prev));
    } catch (err) {
      setLlmError(err.message || '生成失败');
    } finally {
      setGeneratingLlm(false);
    }
  };

  const handleItemClick = (e, item) => {
    onOpenArticle?.(item);
    if (openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(item);
    }
  };

  const getItemHref = (item) =>
    item.lang === 'en' && openMode === 'google_translate'
      ? getGoogleTranslateUrl(item.url)
      : item.url;

  if (loading && !briefing) {
    return (
      <div className="mx-auto max-w-[760px] space-y-6 py-4">
        <div className="animate-pulse space-y-3 border-b border-slate-200 pb-6 dark:border-slate-800">
          <div className="h-3 w-40 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-8 w-64 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-14 w-full rounded-xl bg-slate-100 dark:bg-slate-800/60" />
        </div>
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="animate-pulse space-y-2.5">
            <div className="h-4 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-3.5 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
            <div className="h-3.5 w-5/6 rounded bg-slate-100 dark:bg-slate-800/50" />
          </div>
        ))}
      </div>
    );
  }

  if (!briefing) {
    return (
      <div className="mx-auto max-w-[760px] py-20 text-center text-sm text-slate-400">
        暂无简报数据，后台正在同步最新全球 AI 资讯…
      </div>
    );
  }

  const { modelSnapshot } = briefing;

  return (
    <article className="mx-auto max-w-[760px]">
      {/* Editorial Masthead */}
      <header className="border-b border-slate-200/90 pb-6 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 dark:text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sky-600 dark:text-sky-400">
              {briefing.dateText} · {briefing.edition}
            </span>
            <span>·</span>
            <span>更新于 {formatClockTime(briefing.generatedAt)}</span>
          </div>

          {!pureMode && (
            <div className="flex items-center gap-3">
              {/* Time window toggle */}
              <div className="flex items-center gap-1.5">
                {[24, 48].map((h) => (
                  <button
                    key={h}
                    onClick={() => setWindowHours(h)}
                    className={`transition ${
                      windowHours === h
                        ? 'font-semibold text-slate-900 dark:text-white'
                        : 'hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                  >
                    近{h}h
                  </button>
                ))}
              </div>

              <span className="text-slate-300 dark:text-slate-700">|</span>

              <button
                onClick={handleCopy}
                className="inline-flex items-center gap-1 transition hover:text-slate-800 dark:hover:text-slate-200"
                title="复制纯文本简报，方便粘贴到微信/飞书/笔记"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">已复制</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>复制简报</span>
                  </>
                )}
              </button>

              <button
                onClick={handleGenerateLlm}
                disabled={generatingLlm}
                className="inline-flex items-center gap-1 font-medium text-sky-600 transition hover:text-sky-500 disabled:opacity-50 dark:text-sky-400"
                title={llmEnabled ? '用大模型重新提炼深度主编综述' : '配置大模型 API 可解锁 AI 深度点评'}
              >
                {generatingLlm ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{generatingLlm ? '撰写中…' : 'AI 综述'}</span>
              </button>
            </div>
          )}
        </div>

        <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px] dark:text-white">
          {briefing.title}
        </h1>

        {/* Executive Overview Summary */}
        <div className="mt-4 rounded-xl border-l-3 border-sky-500 bg-slate-100/80 px-4 py-3.5 text-[14px] leading-[1.75] text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
          {briefing.overview}
        </div>

        {llmError && (
          <div className="mt-3 rounded-lg bg-rose-50 px-3.5 py-2 text-xs text-rose-600 dark:bg-rose-950/40 dark:text-rose-300">
            {llmError}
          </div>
        )}

        {/* Optional LLM Executive Synthesis Block (every story directly clickable!) */}
        {briefing.llmBriefing?.content && (
          <div className="mt-4 rounded-2xl border border-sky-200/70 bg-white p-4.5 shadow-2xs sm:p-5 dark:border-sky-500/20 dark:bg-[#111722]">
            <div className="mb-3 flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold whitespace-nowrap text-sky-700 dark:text-sky-400">
                <Sparkles className="h-3.5 w-3.5" />
                AI 主编深度综述
              </span>
              <span className="truncate text-[11px] text-slate-400">
                {formatRelativeTime(briefing.llmBriefing.created_at)} · 点击任意条目看全文解读
              </span>
            </div>
            <InteractiveBriefingBlock
              content={briefing.llmBriefing.content}
              articles={[
                ...(briefing.referencePool || []),
                ...(briefing.sections || []).flatMap((s) => s.items || []),
              ]}
              repos={briefing.openSourceHighlights || []}
              onOpenArticle={(item) => {
                onOpenArticle?.(item);
                onOpenReader?.(item);
              }}
              onOpenRepo={(repo) => onOpenRepo?.(repo)}
            />
          </div>
        )}
      </header>

      {/* Color-Coded Numbered Briefing Sections (Clean headline-only scanning!) */}
      <div className="mt-5 space-y-4">
        {briefing.sections.map((section) => {
          const theme = SECTION_THEMES[section.id] || SECTION_THEMES.product;
          return (
            <section
              key={section.id}
              className={`rounded-2xl border p-4 sm:p-5 ${theme.card}`}
            >
              <div className="mb-3.5 flex items-center gap-2">
                <span
                  className={`inline-flex h-5 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold ${theme.badge}`}
                >
                  {section.num}
                </span>
                <h2 className={`text-[15.5px] font-bold ${theme.title}`}>
                  {section.title}
                </h2>
              </div>

              <ol className={`divide-y ${theme.divider}`}>
                {section.items.map((item, idx) => (
                  <li key={item.id} className="group flex gap-3 py-3 first:pt-0 last:pb-0">
                    <span
                      className={`mt-0.5 w-4 shrink-0 font-mono text-[12px] font-bold tabular-nums ${theme.numText}`}
                    >
                      {idx + 1}.
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        href={getItemHref(item)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => handleItemClick(e, item)}
                        className="block text-[15px] leading-[1.48] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400"
                      >
                        {item.title}
                      </a>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-400 dark:text-slate-500">
                        <span className="font-medium text-slate-500 dark:text-slate-400">
                          {item.sourceName}
                        </span>
                        <span>·</span>
                        <span>{formatRelativeTime(item.publishedAt)}</span>
                        {item.relatedCount > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-sky-600 dark:text-sky-400">
                              {item.relatedCount + 1} 家报道
                            </span>
                          </>
                        )}
                        {item.score > 0 && (
                          <>
                            <span>·</span>
                            <span className="tabular-nums">▲ {item.score}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          );
        })}

        {/* Section 05: Open Source Rising & Model Ranking Snapshot */}
        {(briefing.openSourceHighlights?.length > 0 || modelSnapshot?.topOverall) && (
          <section className={`rounded-2xl border p-4 sm:p-5 ${SECTION_THEMES.opensource.card}`}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex h-5 items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold ${SECTION_THEMES.opensource.badge}`}
                >
                  05
                </span>
                <h2 className={`text-[15.5px] font-bold ${SECTION_THEMES.opensource.title}`}>
                  开源项目与大模型格局速览
                </h2>
              </div>
              <button
                onClick={onOpenOpenSource}
                className="text-xs font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                更多 →
              </button>
            </div>

            {/* Live Top Model Bar */}
            {modelSnapshot?.topOverall && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/70 bg-white/80 px-3.5 py-2.5 text-xs dark:border-emerald-500/20 dark:bg-[#0e1522]/80">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                    <Trophy className="h-3.5 w-3.5 text-amber-500" />
                    当前榜首
                  </span>
                  <span>
                    综合 #1：
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      {modelSnapshot.topOverall.shortName || modelSnapshot.topOverall.name}
                    </strong>
                    <span className="ml-1 text-slate-400">({modelSnapshot.topOverall.intelligenceIndex})</span>
                  </span>
                  {modelSnapshot.topOpen && (
                    <span>
                      开源 #1：
                      <strong className="font-semibold text-slate-900 dark:text-white">
                        {modelSnapshot.topOpen.shortName || modelSnapshot.topOpen.name}
                      </strong>
                      <span className="ml-1 text-slate-400">({modelSnapshot.topOpen.intelligenceIndex})</span>
                    </span>
                  )}
                </div>
                <button
                  onClick={onOpenLeaderboard}
                  className="inline-flex items-center gap-0.5 font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                >
                  完整榜单
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* GitHub AI Rising 4 bullets */}
            {briefing.openSourceHighlights?.length > 0 && (
              <ul className={`divide-y ${SECTION_THEMES.opensource.divider}`}>
                {briefing.openSourceHighlights.map((repo) => (
                  <li key={repo.id} className="py-2.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onOpenRepo?.(repo)}
                      className="group block w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[13.5px] font-semibold text-slate-900 transition group-hover:text-emerald-600 dark:text-slate-100 dark:group-hover:text-emerald-400">
                          {repo.fullName}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          <Star className="h-3 w-3 text-amber-500" />
                          {formatStarCount(repo.stars)}
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {/* Clean Footer Transition */}
      {!pureMode && (
        <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-6 pb-8 text-xs text-slate-400 dark:border-slate-800">
          <div>
            {!llmEnabled ? (
              <button
                onClick={onOpenLlmSettings}
                className="inline-flex items-center gap-1.5 text-slate-500 transition hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
              >
                <Settings className="h-3.5 w-3.5" />
                配置大模型 API（Claude / DeepSeek / Gemini），自动附加 AI 深度趋势点评
              </button>
            ) : (
              <span>已读完本期全部核心简讯</span>
            )}
          </div>

          <button
            onClick={onOpenFeed}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 font-medium text-white transition hover:bg-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            查看全部原始快讯流
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </footer>
      )}
      {pureMode && (
        <footer className="mt-4 pb-8 text-center text-xs text-slate-400 dark:text-slate-600">
          已读完本期全球 AI 简报 · 下拉可刷新最新内容
        </footer>
      )}
    </article>
  );
}
