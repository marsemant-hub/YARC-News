import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ExternalLink,
  Star,
  Loader2,
  Sparkles,
  Zap,
  X,
} from 'lucide-react';
import { apiFetch, formatStarCount } from '../utils.js';
import MarkdownBlock from './MarkdownBlock.jsx';

export default function RepoReaderModal({ repo, pureMode = false, safeTop = false, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!repo?.fullName) return;
    let active = true;
    setData(null);
    setError('');
    setLoading(true);
    apiFetch(`/api/github/reader?repo=${encodeURIComponent(repo.fullName)}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err.message || '加载项目详情失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repo?.fullName]);

  useEffect(() => {
    if (!repo) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [repo, onClose]);

  if (!repo) return null;

  const info = data?.repo || repo;
  const rawInterpretation = data?.interpretation || null;
  const isBrokenLlmText =
    rawInterpretation?.mode === 'llm' &&
    /Output stopped because the token budget|finish_reason\s*=\s*length|Increase max_tokens|lower reasoning effort/i.test(
      rawInterpretation.text || ''
    );
  const interpretation = isBrokenLlmText ? null : rawInterpretation;
  const blocks = data?.blocks || [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`flex h-full w-full max-w-3xl flex-col bg-white shadow-2xl dark:bg-[#0f1522] ${safeTop ? 'pt-10' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
          <button
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-4.5 w-4.5" />
            返回
          </button>

          <div className="flex items-center gap-2">
            <a
              href={info.url}
              className="inline-flex items-center gap-1 text-xs text-slate-400 transition hover:text-emerald-500"
            >
              GitHub 原页
              <ExternalLink className="h-3 w-3" />
            </a>
            {!pureMode && (
              <button
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-8">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
              开源项目
            </span>
            {info.language && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {info.language}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 tabular-nums dark:text-amber-400">
              <Star className="h-3.5 w-3.5 fill-current" />
              {formatStarCount(info.stars)}
            </span>
          </div>

          <h1 className="mt-2.5 font-mono text-xl font-bold break-all text-slate-900 dark:text-white">
            {info.fullName}
          </h1>

          {(info.descriptionZh || info.description) && (
            <p className="mt-2 text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
              {info.descriptionZh || info.description}
            </p>
          )}

          {loading ? (
            <div className="mt-6 space-y-3">
              <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                正在站内拉取项目 README 并生成中文解读…
              </div>
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
              ))}
            </div>
          ) : error ? (
            <div className="mt-5 rounded-xl bg-rose-50 p-4 text-xs text-rose-600 dark:bg-rose-950/30 dark:text-rose-300">
              {error}
            </div>
          ) : (
            <>
              {/* Project Signal Card */}
              {interpretation && (
                <div className="mt-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/45 p-4 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]">
                  <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                    {interpretation.mode === 'llm' ? (
                      <>
                        <Sparkles className="h-3.5 w-3.5" />
                        AI 开源项目速读
                      </>
                    ) : (
                      <>
                        <Zap className="h-3.5 w-3.5" />
                        10 秒项目情报卡
                      </>
                    )}
                  </div>

                  {interpretation.mode === 'llm' ? (
                    <MarkdownBlock content={interpretation.text} />
                  ) : (
                    <div className="space-y-2.5 text-[13.5px] leading-[1.75]">
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">它是干嘛的</div>
                        <p className="text-slate-700 dark:text-slate-300">{interpretation.essence}</p>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">为什么值得关注</div>
                        <p className="text-slate-700 dark:text-slate-300">{interpretation.behind}</p>
                      </div>
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-white">适合谁用</div>
                        <p className="text-slate-700 dark:text-slate-300">{interpretation.action}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Chinese README Body */}
              {blocks.length > 0 && (
                <div className="mt-6">
                  <div className="mb-3 border-b border-slate-200 pb-2 text-xs font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    项目 README 中文精读
                  </div>
                  <div className="space-y-3.5">
                    {blocks.map((b, idx) => {
                      if (b.type === 'heading') {
                        return (
                          <h2
                            key={idx}
                            className="pt-2 text-[15px] font-bold text-slate-900 dark:text-white"
                          >
                            {b.textZh || b.text}
                          </h2>
                        );
                      }
                      if (b.type === 'list') {
                        return (
                          <div key={idx} className="flex gap-2 text-[14px] leading-[1.75] text-slate-700 dark:text-slate-300">
                            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                            <span>{b.textZh || b.text}</span>
                          </div>
                        );
                      }
                      return (
                        <p key={idx} className="text-[14px] leading-[1.8] text-slate-700 dark:text-slate-300">
                          {b.textZh || b.text}
                        </p>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
