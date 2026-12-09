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

export default function BriefingView({
  openMode = 'reader',
  pureMode = false,
  llmEnabled = false,
  onOpenReader,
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
    if (item.lang === 'en' && openMode === 'reader' && onOpenReader) {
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

        {/* Optional LLM Executive Synthesis Block */}
        {briefing.llmBriefing?.content && (
          <div className="mt-4 rounded-2xl border border-sky-200/70 bg-white p-5 shadow-2xs dark:border-sky-500/20 dark:bg-[#111722]">
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-sky-700 dark:text-sky-400">
                <Sparkles className="h-3.5 w-3.5" />
                AI 主编深度综述
              </span>
              <span className="text-[11px] text-slate-400">
                {formatRelativeTime(briefing.llmBriefing.created_at)} · {briefing.llmBriefing.model}
              </span>
            </div>
            <div className="text-[14px] leading-[1.85] whitespace-pre-wrap text-slate-700 dark:text-slate-200">
              {briefing.llmBriefing.content}
            </div>
          </div>
        )}
      </header>

      {/* Numbered Briefing Sections */}
      <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
        {briefing.sections.map((section) => (
          <section key={section.id} className="py-7">
            <div className="mb-5 flex items-baseline gap-2.5">
              <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                {section.num}
              </span>
              <h2 className="text-[17px] font-bold text-slate-900 dark:text-white">
                {section.title}
              </h2>
              <span className="hidden text-xs text-slate-400 sm:inline">
                {section.subtitle}
              </span>
            </div>

            <ol className="space-y-5">
              {section.items.map((item, idx) => (
                <li key={item.id} className="group flex gap-3.5">
                  <span className="mt-0.5 w-5 shrink-0 font-mono text-[13px] font-semibold text-slate-300 tabular-nums dark:text-slate-600">
                    {idx + 1}.
                  </span>
                  <div className="min-w-0 flex-1">
                    <a
                      href={getItemHref(item)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => handleItemClick(e, item)}
                      className="inline text-[15.5px] leading-[1.52] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400"
                    >
                      {item.signalTier === 'S' && (
                        <span
                          className="mr-1.5 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full bg-rose-500"
                          title="重磅"
                        />
                      )}
                      {item.title}
                    </a>

                    {item.digest && (
                      <p className="mt-1 text-[14px] leading-[1.75] text-slate-600 dark:text-slate-400">
                        {item.digest}
                      </p>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-400 dark:text-slate-500">
                      <span className="font-medium text-slate-500 dark:text-slate-400">
                        {item.sourceName}
                      </span>
                      <span>·</span>
                      <span>{formatRelativeTime(item.publishedAt)}</span>
                      {item.relatedCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-sky-600 dark:text-sky-400">
                            综合 {item.relatedCount + 1} 家报道
                          </span>
                        </>
                      )}
                      {item.score > 0 && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums">▲ {item.score}</span>
                        </>
                      )}
                      <button
                        onClick={(e) => handleItemClick(e, item)}
                        className="ml-1 inline-flex items-center gap-0.5 text-sky-600 opacity-0 transition group-hover:opacity-100 dark:text-sky-400"
                      >
                        读中文全文
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {/* Section 05: Open Source Rising & Model Ranking Snapshot */}
        {(briefing.openSourceHighlights?.length > 0 || modelSnapshot?.topOverall) && (
          <section className="py-7">
            <div className="mb-5 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400">
                  05
                </span>
                <h2 className="text-[17px] font-bold text-slate-900 dark:text-white">
                  开源项目与大模型格局速览
                </h2>
              </div>
              <button
                onClick={onOpenOpenSource}
                className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                更多开源与论文 →
              </button>
            </div>

            {/* Live Top Model Bar */}
            {modelSnapshot?.topOverall && (
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#111722]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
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
                  className="inline-flex items-center gap-0.5 font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  完整榜单
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* GitHub AI Rising 4 bullets */}
            {briefing.openSourceHighlights?.length > 0 && (
              <ul className="space-y-3.5">
                {briefing.openSourceHighlights.map((repo) => (
                  <li key={repo.id}>
                    <a
                      href={repo.url}
                      target="_blank"
                      rel="noreferrer"
                      className="group block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[14px] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                          {repo.fullName}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
                          <Star className="h-3 w-3 text-amber-500" />
                          {formatStarCount(repo.stars)}
                        </span>
                      </div>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
                        {repo.descriptionZh || repo.description}
                      </p>
                    </a>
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
