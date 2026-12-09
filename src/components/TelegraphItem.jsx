import React from 'react';
import {
  BookOpen,
  Globe,
  Bookmark,
  Ban,
  ArrowUp,
  MessageSquare,
  ShieldAlert,
  CornerDownRight,
  ExternalLink,
} from 'lucide-react';
import {
  formatRelativeTime,
  getGoogleTranslateUrl,
  SIGNAL_META,
  TOPIC_META,
} from '../utils.js';

export default function TelegraphItem({
  article,
  displayLang,
  openMode = 'reader',
  onOpenReader,
  onSelectEntity,
  onSelectTopic,
  onToggleBookmark,
  onToggleRead,
  onBlockDomain,
}) {
  const isEnglish = article.lang === 'en';
  const hasZhTitle = Boolean(article.titleZh && article.titleZh !== article.title);
  const sig = SIGNAL_META[article.signalTier] || SIGNAL_META.B;

  let primaryTitle = article.title;
  let secondaryTitle = '';
  if (displayLang === 'bilingual' && isEnglish && hasZhTitle) {
    primaryTitle = article.titleZh;
    secondaryTitle = article.title;
  } else if (displayLang === 'zh' && isEnglish && hasZhTitle) {
    primaryTitle = article.titleZh;
  }

  const gTranslateUrl = getGoogleTranslateUrl(article.url);
  const href = isEnglish && openMode === 'google_translate' ? gTranslateUrl : article.url;

  const handleHeadlineClick = (e, target = article) => {
    if (!target.isRead) {
      onToggleRead(target.id, true);
    }
    if (target.lang === 'en' && openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(target);
    }
  };

  return (
    <div
      className={`group border-b border-slate-100 px-3.5 py-2.5 transition last:border-b-0 hover:bg-slate-50/90 dark:border-slate-800/70 dark:hover:bg-slate-800/35 ${
        article.isRead ? 'opacity-70 hover:opacity-100' : ''
      }`}
    >
      <div className="flex items-start gap-2.5">
        {/* Left Signal & Compact Time */}
        <div className="mt-0.5 flex w-12 shrink-0 flex-col items-center gap-1">
          <span
            className={`inline-flex h-5 min-w-6 items-center justify-center rounded px-1.5 text-[10px] font-bold ${sig.cls}`}
            title={`AI 信号等级：${sig.label}`}
          >
            {sig.short}
          </span>
          <span
            className="text-[10px] font-medium text-slate-400 tabular-nums dark:text-slate-500"
            title={new Date(article.publishedAt).toLocaleString()}
          >
            {formatRelativeTime(article.publishedAt, true)}
          </span>
        </div>

        {/* Center Main Content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => handleHeadlineClick(e, article)}
              className="block min-w-0 flex-1 cursor-pointer"
            >
              <h3
                className={`text-[14px] leading-snug font-semibold transition group-hover:text-sky-600 dark:group-hover:text-sky-400 ${
                  article.isRead
                    ? 'text-slate-600 dark:text-slate-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {!article.isRead && (
                  <span className="mr-1.5 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full bg-sky-500" />
                )}
                {primaryTitle}
              </h3>
              {secondaryTitle && (
                <p className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                  {secondaryTitle}
                </p>
              )}
            </a>

            {/* Quick Hover Actions */}
            <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
              {isEnglish && (
                <button
                  onClick={() => {
                    if (!article.isRead) onToggleRead(article.id, true);
                    onOpenReader?.(article);
                  }}
                  className="rounded-md p-1.5 text-sky-600 transition hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-500/15"
                  title="站内中文全文阅读"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                </button>
              )}
              {isEnglish && (
                <a
                  href={gTranslateUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => !article.isRead && onToggleRead(article.id, true)}
                  className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-sky-600 dark:hover:bg-slate-800 dark:hover:text-sky-400"
                  title="Google 整页翻译打开"
                >
                  <Globe className="h-3.5 w-3.5" />
                </a>
              )}
              <a
                href={article.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => !article.isRead && onToggleRead(article.id, true)}
                className="hidden rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 sm:inline-flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
                title="访问原站"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                onClick={() => onToggleBookmark(article.id, !article.isBookmarked)}
                className={`rounded-md p-1.5 transition ${
                  article.isBookmarked
                    ? 'text-amber-500'
                    : 'text-slate-400 hover:bg-slate-100 hover:text-amber-500 dark:hover:bg-slate-800'
                }`}
                title={article.isBookmarked ? '取消收藏' : '收藏'}
              >
                <Bookmark className={`h-3.5 w-3.5 ${article.isBookmarked ? 'fill-current' : ''}`} />
              </button>
              {article.domain && onBlockDomain && (
                <button
                  onClick={() => onBlockDomain(article.domain)}
                  className="hidden rounded-md p-1.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-500 group-hover:inline-flex dark:text-slate-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  title={`屏蔽域名 ${article.domain}`}
                >
                  <Ban className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Inline Meta + Entity/Topic Chips */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              {article.sourceName}
            </span>

            {article.score > 0 && (
              <span className="inline-flex items-center gap-0.5 rounded bg-amber-50 px-1.5 py-0.2 font-semibold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                <ArrowUp className="h-2.5 w-2.5" />
                {article.score}
              </span>
            )}

            {article.discussionUrl && (
              <a
                href={article.discussionUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <MessageSquare className="h-2.5 w-2.5" />
                HN 讨论{article.commentsCount > 0 ? `(${article.commentsCount})` : ''}
              </a>
            )}

            {(article.entities || []).slice(0, 2).map((ent) => (
              <button
                key={ent}
                onClick={() => onSelectEntity?.(ent)}
                className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] font-medium text-slate-600 transition hover:bg-sky-100 hover:text-sky-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-sky-500/20 dark:hover:text-sky-300"
              >
                #{ent}
              </button>
            ))}

            {(article.topics || []).slice(0, 2).map((tId) => {
              const t = TOPIC_META[tId];
              if (!t) return null;
              return (
                <button
                  key={tId}
                  onClick={() => onSelectTopic?.(tId)}
                  className={`rounded px-1.5 py-0.2 text-[10px] font-medium transition hover:opacity-80 ${t.color}`}
                >
                  {t.emoji} {t.label}
                </button>
              );
            })}

            {article.accessStatus === 'restricted' && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 py-0.2 text-[10px] font-medium text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                <ShieldAlert className="h-2.5 w-2.5" />
                {article.accessReason || '受限'}
              </span>
            )}
          </div>

          {/* Techmeme-style Clustered Related Sources */}
          {article.related && article.related.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-slate-100/75 px-2.5 py-1.5 text-[11px] dark:bg-slate-900/70">
              <span className="inline-flex items-center gap-1 font-medium text-slate-500 dark:text-slate-400">
                <CornerDownRight className="h-3 w-3 text-sky-500" />
                同事件多源视角 ({article.related.length}):
              </span>
              {article.related.map((rel) => (
                <a
                  key={rel.id}
                  href={rel.lang === 'en' && openMode === 'google_translate' ? getGoogleTranslateUrl(rel.url) : rel.url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => handleHeadlineClick(e, rel)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 bg-white px-2 py-0.5 font-medium text-slate-700 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-500 dark:hover:text-sky-400"
                  title={rel.titleZh || rel.title}
                >
                  <span>{rel.sourceName}</span>
                  {rel.score > 0 && <span className="text-[10px] text-amber-600 dark:text-amber-400">▲{rel.score}</span>}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
