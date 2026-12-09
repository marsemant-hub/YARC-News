import React, { useEffect, useState, useCallback } from 'react';
import {
  ChevronLeft,
  Loader2,
  ShieldAlert,
  AlertCircle,
} from 'lucide-react';
import { apiFetch } from '../utils.js';

// Hosts known to block HTML <iframe> via X-Frame-Options / CSP frame-ancestors
const IFRAME_BLOCKED_HOSTS = [
  'github.com',
  'huggingface.co',
  'news.ycombinator.com',
  'openai.com',
  'anthropic.com',
  'artificialanalysis.ai',
  'translate.google.com',
  'google.com',
  'x.com',
  'twitter.com',
  'reddit.com',
  'old.reddit.com',
  'arxiv.org',
  'medium.com',
  'substack.com',
  'techcrunch.com',
  'theverge.com',
  'wired.com',
  '36kr.com',
  'ithome.com',
  'mp.weixin.qq.com',
  'jiqizhixin.com',
  'qbitai.com',
  'geekpark.net',
  'deepmind.google',
  'blog.google',
  'simonwillison.net',
  'lesswrong.com',
];

function extractHost(rawUrl = '') {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

function shouldPreferSmartReader(rawUrl = '') {
  const host = extractHost(rawUrl);
  if (!host) return true;
  return IFRAME_BLOCKED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

export default function InAppBrowserModal({ url, title = '', safeTop = false, onClose }) {
  const [viewMode, setViewMode] = useState('reader'); // 'reader' | 'iframe'
  const [iframeLoading, setIframeLoading] = useState(false);

  const [readerData, setReaderData] = useState(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState('');

  const host = extractHost(url);

  useEffect(() => {
    if (!url) {
      setReaderData(null);
      setReaderError('');
      return;
    }
    setViewMode(shouldPreferSmartReader(url) ? 'reader' : 'iframe');
  }, [url]);

  const loadSmartReader = useCallback(async (targetUrl, forceRefresh = false) => {
    if (!targetUrl) return;
    setReaderLoading(true);
    setReaderError('');
    try {
      const data = await apiFetch(
        `/api/browser/read?url=${encodeURIComponent(targetUrl)}&translate=1${forceRefresh ? '&refresh=1' : ''}`
      );
      setReaderData(data);
    } catch (err) {
      setReaderError(err.message || '加载该页面失败');
    } finally {
      setReaderLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!url) return;
    if (viewMode === 'reader') {
      setReaderData(null);
      loadSmartReader(url, false);
    } else {
      setIframeLoading(true);
    }
  }, [url, viewMode, loadSmartReader]);

  useEffect(() => {
    if (!url) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [url, onClose]);

  if (!url) return null;

  const displayTitle = readerData?.titleZh || readerData?.title || title || host || '';
  const blocks = readerData?.blocks || [];

  return (
    <div
      className="fixed inset-0 z-[70] flex justify-end bg-slate-950/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`relative flex h-full w-full max-w-4xl flex-col bg-white shadow-2xl dark:bg-[#0b0f17] ${safeTop ? 'pt-10' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Body: Clean Full-Height View (no top browser toolbar) */}
        {viewMode === 'iframe' ? (
          <div className="relative flex-1 bg-white dark:bg-[#0b0f17]">
            {iframeLoading && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 overflow-hidden bg-slate-200 dark:bg-slate-800">
                <div className="h-full w-1/2 animate-pulse bg-sky-500" />
              </div>
            )}
            <iframe
              key={url}
              src={url}
              title={displayTitle}
              onLoad={() => setIframeLoading(false)}
              className="h-full w-full border-0 bg-white"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
              referrerPolicy="no-referrer"
            />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
            {displayTitle && (
              <h1 className="mb-5 text-[18px] leading-snug font-bold text-slate-900 dark:text-white">
                {displayTitle}
              </h1>
            )}

            {readerLoading ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-400">
                <Loader2 className="h-6 w-6 animate-spin text-sky-500" />
                <p className="mt-3 text-xs">正在加载网页内容…</p>
              </div>
            ) : readerError ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>页面读取遇到问题</span>
                </div>
                <p className="mt-1.5 leading-relaxed">{readerError}</p>
                <button
                  type="button"
                  onClick={() => loadSmartReader(url, true)}
                  className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500"
                >
                  重试
                </button>
              </div>
            ) : readerData?.restricted ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                <div className="flex items-center gap-2 font-semibold">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>目标网站开启了访问限制</span>
                </div>
                <p className="mt-1.5 leading-relaxed">
                  {readerData.restrictedReason || '该站点需要付费订阅、登录或人机验证，无法直接读取正文。'}
                </p>
              </div>
            ) : blocks.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-400">
                <p>未能从该网页提取到正文内容。</p>
                <button
                  type="button"
                  onClick={() => setViewMode('iframe')}
                  className="mt-3 rounded-lg bg-sky-600 px-3.5 py-1.5 font-medium text-white hover:bg-sky-500"
                >
                  尝试直接加载网页
                </button>
              </div>
            ) : (
              <article className="space-y-4 pb-16">
                {blocks.map((block, idx) => {
                  const text = block.textZh || block.text;
                  if (!text) return null;
                  if (block.type === 'heading') {
                    return (
                      <h2
                        key={idx}
                        className="pt-2 text-[15.5px] font-bold text-slate-900 dark:text-slate-100"
                      >
                        {text}
                      </h2>
                    );
                  }
                  if (block.type === 'quote') {
                    return (
                      <blockquote
                        key={idx}
                        className="border-l-2 border-sky-500/60 pl-3.5 text-[14px] leading-[1.75] text-slate-600 italic dark:text-slate-300"
                      >
                        {text}
                      </blockquote>
                    );
                  }
                  if (block.type === 'list') {
                    return (
                      <div
                        key={idx}
                        className="flex items-start gap-2 text-[14.5px] leading-[1.75] text-slate-700 dark:text-slate-300"
                      >
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500/70" />
                        <span>{text}</span>
                      </div>
                    );
                  }
                  return (
                    <p
                      key={idx}
                      className="text-[14.5px] leading-[1.82] text-slate-700 dark:text-slate-300"
                    >
                      {text}
                    </p>
                  );
                })}
              </article>
            )}
          </div>
        )}

        {/* Unobtrusive Floating Back Pill (so user can return without any top toolbar) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="返回"
          className="absolute right-4 bottom-5 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200/80 bg-white/90 text-slate-700 shadow-lg backdrop-blur-md transition hover:scale-105 dark:border-slate-700/80 dark:bg-slate-900/90 dark:text-slate-200"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
