import React, { useState } from 'react';
import { Bookmark, Globe, Ban, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { formatRelativeTime, getGoogleTranslateUrl } from '../utils.js';

export default function NewsRow({
  article,
  openMode = 'reader',
  showEnSubtitle = false,
  compact = false,
  onOpenReader,
  onToggleBookmark,
  onToggleRead,
  onBlockDomain,
}) {
  const [expandedRelated, setExpandedRelated] = useState(false);

  const isEnglish = article.lang === 'en';
  const title = article.titleZh || article.title;
  const summary = article.summaryZh || article.summary;
  const gTranslateUrl = getGoogleTranslateUrl(article.url);
  const href = isEnglish && openMode === 'google_translate' ? gTranslateUrl : article.url;
  const related = article.related || [];

  const handleOpen = (e, target = article) => {
    if (!target.isRead) {
      onToggleRead?.(target.id, true);
    }
    if (openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(target);
    }
  };

  return (
    <article
      className={`group py-4.5 transition ${
        article.isRead ? 'opacity-65 hover:opacity-100' : ''
      }`}
    >
      {/* Headline */}
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => handleOpen(e, article)}
        className="block cursor-pointer"
      >
        <h3
          className={`flex items-start gap-2 text-[16px] leading-[1.48] font-semibold transition group-hover:text-sky-600 dark:group-hover:text-sky-400 ${
            article.isRead
              ? 'text-slate-600 dark:text-slate-400'
              : 'text-slate-900 dark:text-slate-100'
          }`}
        >
          {article.signalTier === 'S' && !article.isRead && (
            <span
              className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"
              title="重磅情报"
            />
          )}
          <span>{title}</span>
        </h3>

        {showEnSubtitle && isEnglish && article.titleZh && article.titleZh !== article.title && (
          <p className="mt-1 text-[12.5px] leading-snug text-slate-400 dark:text-slate-500">
            {article.title}
          </p>
        )}
      </a>

      {/* Concise 1-2 line Chinese context (hidden in compact pure APK mode for fast scanning) */}
      {!compact && summary && (
        <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-[1.65] text-slate-500 dark:text-slate-400">
          {summary}
        </p>
      )}

      {/* Single quiet monochrome metadata row + hover-only subtle actions */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-400 dark:text-slate-500">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium text-slate-600 dark:text-slate-300">
            {article.sourceName}
          </span>
          <span>·</span>
          <span title={new Date(article.publishedAt).toLocaleString()}>
            {formatRelativeTime(article.publishedAt)}
          </span>

          {article.score > 0 && (
            <>
              <span>·</span>
              <span className="tabular-nums">▲ {article.score}</span>
            </>
          )}

          {article.discussionUrl && (
            <>
              <span>·</span>
              <a
                href={article.discussionUrl}
                target="_blank"
                rel="noreferrer"
                className="transition hover:text-slate-700 dark:hover:text-slate-200"
              >
                HN 讨论
              </a>
            </>
          )}

          {related.length > 0 && (
            <>
              <span>·</span>
              <button
                onClick={() => setExpandedRelated((v) => !v)}
                className="inline-flex items-center gap-0.5 font-medium text-sky-600 transition hover:text-sky-500 dark:text-sky-400"
              >
                {related.length + 1} 家报道
                {expandedRelated ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            </>
          )}
        </div>

        {/* Quiet Hover-Reveal Actions (hidden in compact pure APK mode) */}
        {!compact && (
        <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
          {isEnglish && (
            <a
              href={gTranslateUrl}
              target="_blank"
              rel="noreferrer"
              onClick={() => !article.isRead && onToggleRead?.(article.id, true)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-400"
              title="Google 整页翻译打开"
            >
              <Globe className="h-3.5 w-3.5" />
            </a>
          )}
          <a
            href={article.url}
            target="_blank"
            rel="noreferrer"
            onClick={() => !article.isRead && onToggleRead?.(article.id, true)}
            className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            title="访问原站"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <button
            onClick={() => onToggleBookmark?.(article.id, !article.isBookmarked)}
            className={`rounded-md p-1 transition ${
              article.isBookmarked
                ? 'text-amber-500 opacity-100'
                : 'text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800'
            }`}
            title={article.isBookmarked ? '取消收藏' : '收藏'}
          >
            <Bookmark className={`h-3.5 w-3.5 ${article.isBookmarked ? 'fill-current' : ''}`} />
          </button>
          {article.domain && onBlockDomain && (
            <button
              onClick={() => onBlockDomain(article.domain)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              title={`屏蔽域名 ${article.domain}`}
            >
              <Ban className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        )}
      </div>

      {/* Expandable Related Sources (hidden by default to keep stream calm) */}
      {expandedRelated && related.length > 0 && (
        <div className="mt-3 space-y-1.5 border-l-2 border-slate-200 pl-3.5 dark:border-slate-800">
          {related.map((rel) => (
            <a
              key={rel.id}
              href={rel.lang === 'en' && openMode === 'google_translate' ? getGoogleTranslateUrl(rel.url) : rel.url}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => handleOpen(e, rel)}
              className="flex items-baseline justify-between gap-2 text-xs text-slate-600 transition hover:text-sky-600 dark:text-slate-400 dark:hover:text-sky-400"
            >
              <span className="truncate">{rel.titleZh || rel.title}</span>
              <span className="shrink-0 text-[11px] text-slate-400">{rel.sourceName}</span>
            </a>
          ))}
        </div>
      )}
    </article>
  );
}
