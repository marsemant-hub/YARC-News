import React, { useEffect, useState } from 'react';
import { Star, ExternalLink, ArrowUp } from 'lucide-react';
import { apiFetch, formatRelativeTime, formatStarCount, getGoogleTranslateUrl } from '../utils.js';

export default function OpenSourcePapersView({
  githubTrending = [],
  openMode = 'reader',
  onOpenReader,
  onOpenArticle,
}) {
  const [papers, setPapers] = useState([]);
  const [loadingPapers, setLoadingPapers] = useState(true);

  useEffect(() => {
    let mounted = true;
    apiFetch('/api/articles?category=papers&timeRange=7d&sort=hot&limit=25&cluster=0')
      .then((res) => {
        if (mounted) setPapers(res.items || []);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoadingPapers(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handlePaperClick = (e, paper) => {
    onOpenArticle?.(paper);
    if (paper.lang === 'en' && openMode === 'reader' && onOpenReader) {
      e.preventDefault();
      onOpenReader(paper);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      {/* Left: GitHub AI Rising Repos */}
      <section className="lg:col-span-6">
        <div className="mb-4 flex items-baseline justify-between border-b border-slate-200/80 pb-2.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              GitHub AI 飙升开源项目
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              近期 Star 增长最快的前沿 AI / Agent / MCP 仓库
            </p>
          </div>
          <a
            href="https://github.com/trending"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
          >
            GitHub ↗
          </a>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
          {githubTrending.map((repo) => (
            <a
              key={repo.id}
              href={repo.url}
              target="_blank"
              rel="noreferrer"
              className="group block py-4 transition"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-mono text-[14px] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                    {repo.fullName}
                  </span>
                  {repo.isNewRising && (
                    <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      新晋
                    </span>
                  )}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-slate-600 tabular-nums dark:text-slate-300">
                  <Star className="h-3.5 w-3.5 text-amber-500" />
                  {formatStarCount(repo.stars)}
                </span>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                {repo.descriptionZh || repo.description}
              </p>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                {repo.language && <span>{repo.language}</span>}
                <ExternalLink className="h-3 w-3 opacity-0 transition group-hover:opacity-100" />
              </div>
            </a>
          ))}
          {githubTrending.length === 0 && (
            <div className="py-10 text-center text-xs text-slate-400">
              后台正在同步 GitHub AI 飙升项目…
            </div>
          )}
        </div>
      </section>

      {/* Right: Top AI Papers */}
      <section className="lg:col-span-6">
        <div className="mb-4 flex items-baseline justify-between border-b border-slate-200/80 pb-2.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              前沿高赞 AI 论文
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Hugging Face Daily Papers 与精选研究报告，点击直接中文阅读
            </p>
          </div>
          <a
            href="https://huggingface.co/papers"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-slate-400 hover:text-sky-600 dark:hover:text-sky-400"
          >
            HF Papers ↗
          </a>
        </div>

        {loadingPapers ? (
          <div className="space-y-4 py-2">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
            ))}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
            {papers.map((paper) => (
              <a
                key={paper.id}
                href={openMode === 'google_translate' ? getGoogleTranslateUrl(paper.url) : paper.url}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => handlePaperClick(e, paper)}
                className="group block py-4 transition"
              >
                <h3 className="text-[15px] leading-[1.48] font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                  {paper.titleZh || paper.title}
                </h3>
                {(paper.summaryZh || paper.summary) && (
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {paper.summaryZh || paper.summary}
                  </p>
                )}
                <div className="mt-2 flex items-center gap-2 text-[12px] text-slate-400">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    {paper.sourceName}
                  </span>
                  <span>·</span>
                  <span>{formatRelativeTime(paper.publishedAt)}</span>
                  {paper.score > 0 && (
                    <>
                      <span>·</span>
                      <span className="inline-flex items-center font-medium text-slate-600 tabular-nums dark:text-slate-300">
                        <ArrowUp className="h-3 w-3" />
                        {paper.score} 赞
                      </span>
                    </>
                  )}
                </div>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
