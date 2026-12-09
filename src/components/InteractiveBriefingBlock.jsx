import React, { useMemo } from 'react';
import { ChevronRight } from 'lucide-react';

function stripRefTags(text = '') {
  return String(text).replace(/\s*\[#(?:id:)?[^\]]+\]/g, '').trim();
}

function extractRefIds(text = '') {
  const ids = [];
  const regex = /\[#id:([^\]]+)\]/g;
  let m;
  while ((m = regex.exec(String(text))) !== null) {
    const id = m[1].trim();
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function renderInline(text) {
  if (!text) return null;
  const cleaned = stripRefTags(text);
  const parts = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = regex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      parts.push(cleaned.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900 dark:text-slate-100">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em] text-sky-700 dark:bg-slate-800 dark:text-sky-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < cleaned.length) {
    parts.push(cleaned.slice(lastIndex));
  }
  return parts;
}

function extractTokens(text = '') {
  const lower = String(text).toLowerCase();
  const en = (lower.match(/[a-z][a-z0-9.+-]{2,}/g) || []).filter(
    (w) => !['the', 'and', 'for', 'with', 'from', 'that', 'this', 'new', 'model', 'models'].includes(w)
  );
  const zhRuns = lower.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const zhBigrams = [];
  for (const run of zhRuns) {
    for (let i = 0; i < run.length - 1; i++) {
      zhBigrams.push(run.slice(i, i + 2));
    }
  }
  return { en: new Set(en), zh: new Set(zhBigrams) };
}

function matchBestTarget(queryText, articles, repos) {
  if (!queryText) return null;
  const q = extractTokens(queryText);
  if (q.en.size === 0 && q.zh.size === 0) return null;

  let bestArticle = null;
  let bestArticleScore = 0;

  for (const art of articles) {
    const hay = `${art.titleZh || ''} ${art.title || ''} ${(art.entities || []).join(' ')} ${(art.summaryZh || '').slice(0, 120)}`;
    const h = extractTokens(hay);
    let score = 0;
    for (const w of q.en) {
      if (h.en.has(w)) score += w.length >= 5 ? 6 : 4;
    }
    for (const bg of q.zh) {
      if (h.zh.has(bg)) score += 2.5;
    }
    if (score > bestArticleScore) {
      bestArticleScore = score;
      bestArticle = art;
    }
  }

  let bestRepo = null;
  let bestRepoScore = 0;
  for (const repo of repos) {
    const hay = `${repo.fullName || ''} ${repo.name || ''} ${repo.descriptionZh || ''} ${repo.description || ''}`;
    const h = extractTokens(hay);
    let score = 0;
    for (const w of q.en) {
      if (h.en.has(w)) score += w.length >= 4 ? 7 : 4;
    }
    for (const bg of q.zh) {
      if (h.zh.has(bg)) score += 2;
    }
    if (score > bestRepoScore) {
      bestRepoScore = score;
      bestRepo = repo;
    }
  }

  if (bestRepo && bestRepoScore >= 10 && bestRepoScore > bestArticleScore) {
    return { type: 'repo', item: bestRepo };
  }
  if (bestArticle && bestArticleScore >= 6) {
    return { type: 'article', item: bestArticle };
  }
  return null;
}

function parseBriefingBlocks(content = '') {
  const lines = String(content).replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let inVerdictSection = false;
  let currentStory = null;

  const flushStory = () => {
    if (currentStory) {
      blocks.push(currentStory);
      currentStory = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^[-*_]{3,}$/.test(line)) {
      flushStory();
      blocks.push({ type: 'hr' });
      continue;
    }

    // Markdown headings (# ... #### ...)
    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flushStory();
      const text = stripRefTags(hMatch[2].replace(/\*\*/g, ''));
      inVerdictSection = /一句话|风向|总结|判断/.test(text);
      blocks.push({ type: 'heading', level: hMatch[1].length, text });
      continue;
    }

    // Section sub-headers like "🔥 今日头条"
    const cleanBare = stripRefTags(line.replace(/^[-*•]\s+/, '').replace(/\*\*/g, ''));
    if (
      /^(🔥|📄|🚀|💡|🧭|📌|⚡)/.test(cleanBare) &&
      cleanBare.length <= 24 &&
      !line.includes('：') &&
      !line.includes('[#')
    ) {
      flushStory();
      inVerdictSection = /一句话|风向|总结|判断/.test(cleanBare);
      blocks.push({ type: 'heading', level: 3, text: cleanBare });
      continue;
    }

    // Pattern A: Standalone bold headline line with 0, 1, or MULTIPLE [#id:xxx] tags!
    const boldTitleMatch = line.match(
      /^(?:(?:\d+[.)、]|[-*•])\s+)?\*\*([^*]{4,140})\*\*\s*((?:\[#(?:id:)?[^\]]+\][\s、,，/]*)*)$/
    );
    if (boldTitleMatch && !inVerdictSection) {
      flushStory();
      const title = boldTitleMatch[1].replace(/[：:]\s*$/, '').trim();
      const refIds = extractRefIds(boldTitleMatch[2] || '');
      if (
        refIds.length === 0 &&
        /^(今日全球\s*AI\s*情报简报|今日头条|开源与论文亮点|一句话风向判断)/.test(title)
      ) {
        inVerdictSection = /一句话|风向/.test(title);
        blocks.push({ type: 'heading', level: 3, text: title });
      } else {
        currentStory = {
          type: 'story',
          title,
          refIds,
          paragraphs: [],
        };
      }
      continue;
    }

    // Pattern B: Inline bold title + colon + description on one line (supports multiple [#id:...])
    const inlineStoryMatch = line.match(
      /^(?:(?:\d+[.)、]|[-*•])\s+)?\*\*([^*]{4,120})\*\*[：:]\s*(.+)$/
    );
    if (inlineStoryMatch && !inVerdictSection) {
      flushStory();
      const bodyRaw = inlineStoryMatch[2];
      const refIds = extractRefIds(bodyRaw);
      const bodyClean = stripRefTags(bodyRaw);
      currentStory = {
        type: 'story',
        title: inlineStoryMatch[1].trim(),
        refIds,
        paragraphs: bodyClean ? [bodyClean] : [],
      };
      continue;
    }

    // Regular paragraph: attach to active story if one is open, else standalone paragraph
    const paraRefs = extractRefIds(line);
    const cleanedPara = stripRefTags(line.replace(/^[-*•]\s+/, ''));
    if (currentStory) {
      for (const id of paraRefs) {
        if (!currentStory.refIds.includes(id)) currentStory.refIds.push(id);
      }
      if (cleanedPara) currentStory.paragraphs.push(cleanedPara);
    } else if (cleanedPara) {
      blocks.push({ type: 'paragraph', text: cleanedPara });
    }
  }

  flushStory();
  return blocks;
}

export default function InteractiveBriefingBlock({
  content,
  articles = [],
  repos = [],
  onOpenArticle,
  onOpenRepo,
}) {
  const { parsedBlocks, articleMap } = useMemo(() => {
    const map = new Map();
    for (const a of articles) {
      if (a?.id && !map.has(a.id)) map.set(a.id, a);
    }
    return {
      parsedBlocks: parseBriefingBlocks(content),
      articleMap: map,
    };
  }, [content, articles]);

  if (!content) return null;

  return (
    <div className="space-y-3 text-[14px] leading-[1.72] text-slate-700 dark:text-slate-300">
      {parsedBlocks.map((b, idx) => {
        if (b.type === 'hr') {
          return <hr key={idx} className="my-2.5 border-slate-200/80 dark:border-slate-800" />;
        }

        if (b.type === 'heading') {
          return (
            <h4
              key={idx}
              className="pt-1.5 text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-white"
            >
              {b.text}
            </h4>
          );
        }

        if (b.type === 'story') {
          // Resolve all explicit refIds first, then fallback to fuzzy match
          const resolvedTargets = [];
          const seenIds = new Set();
          for (const rid of b.refIds || []) {
            if (articleMap.has(rid) && !seenIds.has(rid)) {
              seenIds.add(rid);
              resolvedTargets.push({ type: 'article', item: articleMap.get(rid) });
            }
          }
          if (resolvedTargets.length === 0) {
            const fuzzy = matchBestTarget(`${b.title} ${b.paragraphs.join(' ')}`, articles, repos);
            if (fuzzy) resolvedTargets.push(fuzzy);
          }

          if (resolvedTargets.length > 0) {
            const primary = resolvedTargets[0];
            const extras = resolvedTargets.slice(1);
            const openTarget = (t) => {
              if (t.type === 'repo') {
                onOpenRepo?.(t.item);
              } else {
                onOpenArticle?.(t.item);
              }
            };

            return (
              <div
                key={idx}
                className="-mx-2.5 rounded-xl px-2.5 py-2 transition hover:bg-sky-500/8 active:bg-sky-500/15"
              >
                <button
                  type="button"
                  onClick={() => openTarget(primary)}
                  className="group block w-full text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 transition group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-400">
                      {b.title}
                    </span>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-sky-500" />
                  </div>
                  {b.paragraphs.map((p, pIdx) => (
                    <p key={pIdx} className="mt-1 text-[13.5px] leading-[1.7] text-slate-600 dark:text-slate-300/90">
                      {renderInline(p)}
                    </p>
                  ))}
                </button>

                {/* If Claude merged 2+ stories into one item, expose compact tappable pills for the additional stories */}
                {extras.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {resolvedTargets.map((t, tIdx) => (
                      <button
                        key={t.item.id || tIdx}
                        type="button"
                        onClick={() => openTarget(t)}
                        className="inline-flex max-w-full items-center gap-1 rounded-md border border-sky-500/25 bg-sky-500/8 px-2 py-0.5 text-[11px] font-medium text-sky-700 transition hover:bg-sky-500/15 dark:text-sky-300"
                      >
                        <span className="truncate">
                          报道 {tIdx + 1}：{(t.item.titleZh || t.item.title || '').slice(0, 22)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
            <div key={idx} className="space-y-1">
              <div className="font-semibold text-slate-900 dark:text-slate-100">{b.title}</div>
              {b.paragraphs.map((p, pIdx) => (
                <p key={pIdx} className="text-[13.5px] leading-[1.7] text-slate-600 dark:text-slate-300/90">
                  {renderInline(p)}
                </p>
              ))}
            </div>
          );
        }

        return (
          <p key={idx} className="leading-[1.75]">
            {renderInline(b.text)}
          </p>
        );
      })}
    </div>
  );
}
