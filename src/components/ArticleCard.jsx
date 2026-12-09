import React, { useState } from 'react';
import {
  ExternalLink,
  Bookmark,
  Check,
  Languages,
  Sparkles,
  MessageSquare,
  ArrowUp,
  Loader2,
  BookOpen,
  Globe,
  ShieldAlert,
  Ban,
  CornerDownRight,
} from 'lucide-react';
import {
  CATEGORY_META,
  formatRelativeTime,
  getGoogleTranslateUrl,
  SIGNAL_META,
  TOPIC_META,
} from '../utils.js';

export default function ArticleCard({
  article,
  displayLang,
  openMode = 'reader',
  llmEnabled,
  onOpenReader,
  onSelectEntity,
  onSelectTopic,
  onBlockDomain,
  onToggleBookmark,
  onToggleRead,
  onTranslate,
  onAiSummary,
  onOpenLlmSettings,
}) {
  const [translating, setTranslating] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [actionError, setActionError] = useState('');

  const catMeta = CATEGORY_META[article.category] || CATEGORY_META.media;
  const isEnglish = article.lang === 'en';
  const hasZhTitle = Boolean(article.titleZh && article.titleZh !== article.title);

  let primaryTitle = article.title;
  let secondaryTitle = '';
  if (displayLang === 'bilingual' && isEnglish && hasZhTitle) {
    primaryTitle = article.titleZh;
    secondaryTitle = article.title;
  } else if (displayLang === 'zh' && isEnglish && hasZhTitle) {
    primaryTitle = article.titleZh;
  }

  let displaySummary = article.summary;
  if (displayLang !== 'original' && isEnglish && article.summaryZh) {
    displaySummary = article.summaryZh;
  }

  const gTranslateUrl = getGoogleTranslateUrl(article.url);

  const handleOpenExternal = () => {
    if (!article.isRead) {
      onToggleRead(article.id, true);
    }
  };

  const handleHeadlineClick = (e) => {
    if (!article.isRead) {
      onToggleRead(article.id, true);
    }
    if (isEnglish && openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(article);
    }
  };

  const headlineHref =
    isEnglish && openMode === 'google_translate' ? gTranslateUrl : article.url;

  const handleTranslateClick = async () => {
    setTranslating(true);
    setActionError('');
    try {
      await onTranslate(article.id);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setTranslating(false);
    }
  };

  const handleAiSummaryClick = async () => {
    if (!llmEnabled) {
      onOpenLlmSettings();
      return;
    }
    setSummarizing(true);
    setActionError('');
    try {
      await onAiSummary(article.id);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <article
      className={`group rounded-2xl border p-4 transition-all ${
        article.isRead
          ? 'border-slate-200/60 bg-white/70 opacity-80 hover:opacity-100 dark:border-slate-800/60 dark:bg-[#111827]/60'
          : 'border-slate-200/90 bg-white shadow-2xs hover:border-sky-300/70 hover:shadow-sm dark:border-slate-800 dark:bg-[#111827] dark:hover:border-sky-500/40'
      }`}
    >
      {/* Top Meta Row */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {!article.isRead && (
            <span className="h-2 w-2 rounded-full bg-sky-500" title="未读" />
          )}
          {article.signalTier && article.signalTier !== 'B' && (
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                SIGNAL_META[article.signalTier]?.cls || ''
              }`}
            >
              {SIGNAL_META[article.signalTier]?.label}
            </span>
          )}
          <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${catMeta.badge}`}>
            {catMeta.label}
          </span>
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            {article.sourceName}
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="text-slate-400 dark:text-slate-500" title={new Date(article.publishedAt).toLocaleString()}>
            {formatRelativeTime(article.publishedAt)}
          </span>
          {article.author && (
            <span className="hidden text-slate-400 sm:inline dark:text-slate-500">
              · {article.author}
            </span>
          )}
          {article.accessStatus === 'restricted' && (
            <span
              className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
              title="该外部网站存在反爬验证、登录墙或付费墙限制"
            >
              <ShieldAlert className="h-3 w-3" />
              {article.accessReason || '外站受限'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs">
          {article.score > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
              <ArrowUp className="h-3 w-3" />
              {article.score}
            </span>
          )}
          {article.commentsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
              <MessageSquare className="h-3 w-3" />
              {article.commentsCount}
            </span>
          )}
        </div>
      </div>

      {/* Headline */}
      <a
        href={headlineHref}
        target="_blank"
        rel="noreferrer"
        onClick={handleHeadlineClick}
        className="block cursor-pointer"
      >
        <h3
          className={`text-[15px] leading-snug font-semibold transition group-hover:text-sky-600 dark:group-hover:text-sky-400 ${
            article.isRead
              ? 'text-slate-600 dark:text-slate-400'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          {primaryTitle}
        </h3>
        {secondaryTitle && (
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            {secondaryTitle}
          </p>
        )}
      </a>

      {/* Summary */}
      {displaySummary && (
        <p className="mt-2.5 line-clamp-3 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
          {displaySummary}
        </p>
      )}

      {/* Entity & Topic Tags */}
      {((article.entities && article.entities.length > 0) || (article.topics && article.topics.length > 0)) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {(article.entities || []).map((ent) => (
            <button
              key={ent}
              onClick={() => onSelectEntity?.(ent)}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-sky-100 hover:text-sky-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
            >
              #{ent}
            </button>
          ))}
          {(article.topics || []).map((tId) => {
            const t = TOPIC_META[tId];
            if (!t) return null;
            return (
              <button
                key={tId}
                onClick={() => onSelectTopic?.(tId)}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition hover:opacity-80 ${t.color}`}
              >
                {t.emoji} {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Techmeme-style Related Coverage */}
      {article.related && article.related.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100/80 px-3 py-2 text-[11px] dark:bg-slate-900/70">
          <span className="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-slate-400">
            <CornerDownRight className="h-3.5 w-3.5 text-sky-500" />
            同事件关联报道 ({article.related.length}):
          </span>
          {article.related.map((rel) => (
            <a
              key={rel.id}
              href={rel.lang === 'en' && openMode === 'google_translate' ? getGoogleTranslateUrl(rel.url) : rel.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (rel.lang === 'en' && openMode === 'reader' && onOpenReader) {
                  e.preventDefault();
                  onOpenReader(rel);
                }
              }}
              className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-400"
              title={rel.titleZh || rel.title}
            >
              {rel.sourceName}
            </a>
          ))}
        </div>
      )}

      {/* AI Summary Box */}
      {article.aiSummary && (
        <div className="mt-3 rounded-xl border border-sky-200/70 bg-sky-50/70 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:border-sky-500/25 dark:bg-sky-950/30 dark:text-slate-200">
          <div className="mb-1 flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400">
            <Sparkles className="h-3.5 w-3.5" />
            AI 精读要点
          </div>
          {article.aiSummary}
        </div>
      )}

      {actionError && (
        <p className="mt-2 text-xs text-rose-500">{actionError}</p>
      )}

      {/* Action Footer */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
        <div className="flex flex-wrap items-center gap-1.5">
          {isEnglish && (
            <>
              <button
                onClick={() => {
                  handleOpenExternal();
                  onOpenReader?.(article);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 transition hover:bg-sky-100 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
              >
                <BookOpen className="h-3.5 w-3.5" />
                中文阅读
              </button>

              <a
                href={gTranslateUrl}
                target="_blank"
                rel="noreferrer"
                onClick={handleOpenExternal}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                title="使用 Google 翻译打开完整中文网页"
              >
                <Globe className="h-3.5 w-3.5" />
                翻译网页
              </a>
            </>
          )}

          <a
            href={article.url}
            target="_blank"
            rel="noreferrer"
            onClick={handleOpenExternal}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {isEnglish ? '英文原站' : '阅读原文'}
          </a>

          {article.discussionUrl && (
            <a
              href={article.discussionUrl}
              target="_blank"
              rel="noreferrer"
              onClick={handleOpenExternal}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-emerald-600 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-500/15"
              title="直接查看完全开放的 Hacker News 社区讨论"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              HN 讨论
            </a>
          )}

          {isEnglish && (!article.titleZh || (article.summary && !article.summaryZh)) && (
            <button
              onClick={handleTranslateClick}
              disabled={translating}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-sky-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
            >
              {translating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              {translating ? '翻译中…' : '翻摘要'}
            </button>
          )}

          {!article.aiSummary && (
            <button
              onClick={handleAiSummaryClick}
              disabled={summarizing}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-sky-50 hover:text-sky-600 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-sky-500/15 dark:hover:text-sky-400"
              title={llmEnabled ? '用 AI 提炼 3 条核心要点' : '配置大模型 API 后可用'}
            >
              {summarizing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {summarizing ? 'AI 分析中…' : 'AI 精读'}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1">
          {article.domain && onBlockDomain && (
            <button
              onClick={() => onBlockDomain(article.domain)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              title={`屏蔽域名 ${article.domain}（后续不再展示该网站文章）`}
            >
              <Ban className="h-3.5 w-3.5" />
              <span className="hidden md:inline">屏蔽此站</span>
            </button>
          )}

          <button
            onClick={() => onToggleRead(article.id, !article.isRead)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition ${
              article.isRead
                ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
            title={article.isRead ? '标为未读' : '标为已读'}
          >
            <Check className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{article.isRead ? '已读' : '标已读'}</span>
          </button>

          <button
            onClick={() => onToggleBookmark(article.id, !article.isBookmarked)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs transition ${
              article.isBookmarked
                ? 'bg-amber-50 font-medium text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
                : 'text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-amber-400'
            }`}
            title={article.isBookmarked ? '取消收藏' : '收藏'}
          >
            <Bookmark className={`h-3.5 w-3.5 ${article.isBookmarked ? 'fill-current' : ''}`} />
            <span className="hidden sm:inline">{article.isBookmarked ? '已收藏' : '收藏'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
