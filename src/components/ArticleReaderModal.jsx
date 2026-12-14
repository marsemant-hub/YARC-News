import React, { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  Globe,
  Bookmark,
  Sparkles,
  RefreshCw,
  Loader2,
  BookOpen,
  AlertCircle,
  ShieldAlert,
  Ban,
  MessageSquare,
  Zap,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
} from 'lucide-react';
import { apiFetch, CATEGORY_META, formatRelativeTime, getGoogleTranslateUrl } from '../utils.js';
import MarkdownBlock from './MarkdownBlock.jsx';

export default function ArticleReaderModal({
  article,
  defaultMode = 'bilingual',
  pureMode = false,
  safeTop = false,
  llmEnabled,
  onClose,
  onBlockDomain,
  onToggleBookmark,
  onAiSummary,
  onOpenLlmSettings,
  onArticleUpdated,
}) {
  const [mode, setMode] = useState(defaultMode === 'original' ? 'original' : defaultMode === 'zh' ? 'zh' : 'bilingual');
  const [reader, setReader] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showFullText, setShowFullText] = useState(true);

  const loadReader = async (forceRefresh = false) => {
    if (!article) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(
        `/api/articles/${encodeURIComponent(article.id)}/reader${forceRefresh ? '?refresh=1' : ''}`
      );
      setReader(data.reader);
      if (data.article && onArticleUpdated) {
        onArticleUpdated(data.article);
      }
    } catch (err) {
      setError(err.message || '抓取原文失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (article) {
      setReader(null);
      setShowFullText(true);
      setMode(article.lang === 'zh' ? 'original' : defaultMode === 'bilingual' ? 'bilingual' : 'zh');
      loadReader(false);
    }
  }, [article?.id]);

  // Close on Escape
  useEffect(() => {
    if (!article) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [article, onClose]);

  if (!article) return null;

  const catMeta = CATEGORY_META[article.category] || CATEGORY_META.media;
  const gTranslateUrl = getGoogleTranslateUrl(article.url);
  const rawInterpretation = reader?.interpretation || null;
  const isBrokenLlmText =
    rawInterpretation?.mode === 'llm' &&
    /Output stopped because the token budget|finish_reason\s*=\s*length|Increase max_tokens|lower reasoning effort/i.test(
      rawInterpretation.text || ''
    );
  const interpretation = isBrokenLlmText
    ? {
        mode: 'builtin',
        essence: '这是一条来自全球 AI 一线的最新动态，说明相关产品或技术正在持续演进。',
        behind: '建议结合上方 10 秒情报卡与下方正文快速把握核心事实与趋势变化。',
        action: '如果正好和你关注的模型或工具相关，可以往下浏览完整正文。',
      }
    : rawInterpretation;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl dark:bg-[#0f1522] ${safeTop ? 'pt-10' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Reader Toolbar */}
        {pureMode ? (
          <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
            <button
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4.5 w-4.5" />
              返回简报
            </button>
            <a
              href={article.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
            >
              原站
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-sky-500" />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              站内中文翻译阅读器
            </span>
            {article.lang === 'en' && (
              <div className="ml-1 inline-flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800">
                {[
                  { id: 'zh', label: '纯中文' },
                  { id: 'bilingual', label: '中英对照' },
                  { id: 'original', label: '英文原文' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setMode(opt.id)}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      mode === opt.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {article.lang === 'en' && (
              <a
                href={gTranslateUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 transition hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                title="在 Google 翻译中打开带排版的完整翻译网页"
              >
                <Globe className="h-3.5 w-3.5" />
                Google 整页翻译
              </a>
            )}

            <a
              href={article.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              原站
            </a>

            <button
              onClick={() => onToggleBookmark(article.id, !article.isBookmarked)}
              className={`rounded-lg p-1.5 transition ${
                article.isBookmarked
                  ? 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-amber-600 dark:hover:bg-slate-800'
              }`}
              title={article.isBookmarked ? '取消收藏' : '收藏'}
            >
              <Bookmark className={`h-4 w-4 ${article.isBookmarked ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={() => loadReader(true)}
              disabled={loading}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="重新抓取并翻译"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="关闭 (ESC)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        )}

        {/* Scrollable Reader Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-9">
          {/* Meta */}
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${catMeta.badge}`}>
              {catMeta.label}
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {article.sourceName}
            </span>
            <span>·</span>
            <span>{formatRelativeTime(article.publishedAt)}</span>
            {article.author && (
              <>
                <span>·</span>
                <span>{article.author}</span>
              </>
            )}
          </div>

          {/* Title */}
          <h1 className="text-xl leading-snug font-bold text-slate-900 sm:text-2xl dark:text-white">
            {mode === 'original' ? article.title : reader?.titleZh || article.titleZh || article.title}
          </h1>
          {article.lang === 'en' && mode === 'bilingual' && (
            <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              {article.title}
            </p>
          )}

          {/* ⚡ 10-Second Signal Card + Automatic Behind-the-Signal Interpretation (Zero extra clicks!) */}
          {!loading && !error && !reader?.restricted && (reader?.signalBrief?.keyPoints?.length > 0 || interpretation) && (
            <div className="mt-5 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-4.5 dark:border-slate-800 dark:bg-[#131b2b]">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Zap className="h-3.5 w-3.5 text-sky-500" />
                10 秒情报卡
              </div>

              {/* 3 Pure Chinese Key Points */}
              {reader?.signalBrief?.keyPoints?.length > 0 && (
                <ol className="mt-3 space-y-2.5">
                  {reader.signalBrief.keyPoints.map((pt, i) => (
                    <li
                      key={i}
                      className="flex gap-2.5 text-[14px] leading-[1.7] text-slate-800 dark:text-slate-200"
                    >
                      <span className="mt-0.5 inline-flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-sky-500/15 font-mono text-[10px] font-bold text-sky-700 dark:bg-sky-400/20 dark:text-sky-300">
                        {i + 1}
                      </span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ol>
              )}

              {/* Automatic Behind-the-Signal Deep Interpretation (Shown Immediately!) */}
              {interpretation && (
                <div className="mt-4 rounded-xl border border-sky-200/80 bg-white p-4 dark:border-sky-500/25 dark:bg-[#0d1421]">
                  {interpretation.mode === 'llm' ? (
                    <div className="space-y-2">
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                        <Sparkles className="h-3 w-3" />
                        AI 深度信号解读
                      </div>
                      <MarkdownBlock content={interpretation.text} />
                    </div>
                  ) : (
                    <div className="space-y-3 text-[13.5px] leading-[1.75]">
                      <div>
                        <div className="mb-0.5 text-xs font-bold text-slate-900 dark:text-white">
                          一句话看懂
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">
                          {interpretation.essence}
                        </p>
                      </div>

                      <div>
                        <div className="mb-0.5 text-xs font-bold text-slate-900 dark:text-white">
                          背后的信号
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">
                          {interpretation.behind}
                        </p>
                      </div>

                      <div>
                        <div className="mb-0.5 text-xs font-bold text-slate-900 dark:text-white">
                          要不要关心
                        </div>
                        <p className="text-slate-700 dark:text-slate-300">
                          {interpretation.action}
                        </p>
                      </div>

                      {!llmEnabled && !pureMode && (
                        <div className="flex justify-end border-t border-slate-100 pt-2 dark:border-slate-800/80">
                          <button
                            onClick={onOpenLlmSettings}
                            className="text-[11px] text-slate-400 transition hover:text-sky-600 dark:hover:text-sky-400"
                          >
                            配置 DeepSeek / Gemini API 可解锁定制长文推演 →
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Full Text Divider & Collapse Toggle */}
          {!loading && !error && !reader?.restricted && (
            <div className="my-5 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                正文全文
              </span>
              <button
                onClick={() => setShowFullText((v) => !v)}
                className="inline-flex items-center gap-1 text-xs text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showFullText ? (
                  <>
                    收起正文 <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    展开正文 <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          )}

          {/* Body Content */}
          {loading ? (
            <div className="space-y-4 py-4">
              <div className="flex items-center gap-2 text-sm text-sky-600 dark:text-sky-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                正在抓取原网页正文并自动翻译为中文（首次加载约需 2-5 秒，之后自动缓存秒开）…
              </div>
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="space-y-2 animate-pulse">
                  <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-11/12 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-4/5 rounded bg-slate-100 dark:bg-slate-800/60" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
                <AlertCircle className="h-4 w-4" />
                未能直接提取该网站正文（{error}）
              </div>
              <p className="mt-1.5 text-xs text-rose-600/90 dark:text-rose-300/80">
                部分海外站点启用了人机验证或付费墙保护。你可以直接点击下方按钮，通过 Google 整页翻译查看完整中文页面：
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={gTranslateUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-500"
                >
                  <Globe className="h-3.5 w-3.5" />
                  使用 Google 翻译打开中文网页
                </a>
                <a
                  href={article.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  打开原站
                </a>
              </div>
            </div>
          ) : reader?.restricted ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-5 dark:border-amber-500/30 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4" />
                该外部网站访问受限：{reader.restrictedReason || '反爬验证或付费墙限制'}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-amber-700/90 dark:text-amber-300/90">
                来源域名 <span className="font-mono font-semibold">{article.domain}</span> 启用了人机验证、登录墙或付费订阅拦截，无法直接读取正文。平台已自动将其标记为「受限站点」，在默认开启过滤后不会再干扰你的阅读流。
              </p>
              {article.summaryZh || article.summary ? (
                <div className="mt-3 rounded-lg bg-white/80 p-3 text-xs leading-relaxed text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                  <div className="mb-1 font-semibold text-slate-500">已有摘要：</div>
                  {article.summaryZh || article.summary}
                </div>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                {article.domain && onBlockDomain && (
                  <button
                    onClick={() => {
                      onBlockDomain(article.domain);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    永久屏蔽 {article.domain}
                  </button>
                )}
                {article.discussionUrl && (
                  <a
                    href={article.discussionUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    查看开放的 HN 社区讨论
                  </a>
                )}
                <a
                  href={article.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  自行前往原站尝试
                </a>
              </div>
            </div>
          ) : showFullText ? (
            <div className="space-y-5">
              {reader?.sourceMethod === 'summary_fallback' && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
                  <span>该网站限制自动全文抓取，当前显示已翻译的精华摘要。如需完整网页，可使用 Google 整页翻译打开：</span>
                  <a
                    href={gTranslateUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1 font-medium text-white hover:bg-amber-500"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    Google 整页翻译
                  </a>
                </div>
              )}

              {(reader?.blocks || []).map((block, idx) => {
                const zhText = block.textZh || block.text;
                const enText = block.text;

                if (block.type === 'heading') {
                  return (
                    <div key={idx} className="pt-2">
                      <h2 className="text-base font-bold text-slate-900 sm:text-lg dark:text-white">
                        {mode === 'original' ? enText : zhText}
                      </h2>
                      {mode === 'bilingual' && article.lang === 'en' && zhText !== enText && (
                        <p className="mt-0.5 text-xs font-medium text-slate-400 dark:text-slate-500">
                          {enText}
                        </p>
                      )}
                    </div>
                  );
                }

                if (block.type === 'quote') {
                  return (
                    <blockquote
                      key={idx}
                      className="border-l-3 border-sky-400 bg-slate-50/80 py-2.5 pr-3 pl-4 text-sm leading-7 text-slate-700 dark:bg-slate-900/60 dark:text-slate-200"
                    >
                      <p>{mode === 'original' ? enText : zhText}</p>
                      {mode === 'bilingual' && article.lang === 'en' && zhText !== enText && (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                          {enText}
                        </p>
                      )}
                    </blockquote>
                  );
                }

                if (block.type === 'list') {
                  return (
                    <div key={idx} className="flex gap-2.5 text-[15px] leading-7 text-slate-800 dark:text-slate-200">
                      <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" />
                      <div>
                        <p>{mode === 'original' ? enText : zhText}</p>
                        {mode === 'bilingual' && article.lang === 'en' && zhText !== enText && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                            {enText}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={idx} className="text-[15px] leading-8 text-slate-800 dark:text-slate-200">
                    <p>{mode === 'original' ? enText : zhText}</p>
                    {mode === 'bilingual' && article.lang === 'en' && zhText !== enText && (
                      <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400 dark:text-slate-500">
                        {enText}
                      </p>
                    )}
                  </div>
                );
              })}

              {(!reader?.blocks || reader.blocks.length === 0) && (
                <div className="py-6 text-center text-sm text-slate-400">
                  暂无可提取正文，请点击右上角「Google 整页翻译」查看完整中文页面。
                </div>
              )}

              {/* Bottom footer link */}
              {!pureMode && (
                <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-400 dark:border-slate-800">
                  <span>
                    提取方式：{reader?.sourceMethod === 'jina' ? '深度正文解析引擎' : reader?.sourceMethod === 'direct' ? '网页正文直取' : '摘要模式'}
                    {reader?.cached ? '（已命中本地中文缓存）' : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    {article.lang === 'en' && (
                      <a
                        href={gTranslateUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-600 hover:underline dark:text-sky-400"
                      >
                        在 Google 整页翻译中查看完整排版 →
                      </a>
                    )}
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-slate-600 hover:underline dark:hover:text-slate-300"
                    >
                      访问原网站
                    </a>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
