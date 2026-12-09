import React from 'react';

function renderInline(text) {
  if (!text) return null;
  // Parse **bold** and `code` cleanly without ever showing raw asterisks
  const parts = String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800 dark:bg-slate-800 dark:text-slate-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export default function MarkdownBlock({ content = '', className = '' }) {
  if (!content) return null;

  const lines = String(content).replace(/\r\n/g, '\n').split('\n');
  const elements = [];
  let listItems = [];

  const flushList = (keyPrefix) => {
    if (!listItems.length) return;
    elements.push(
      <ul key={`${keyPrefix}-ul`} className="space-y-1.5 pl-1">
        {listItems.map((item, i) => (
          <li key={i} className="flex gap-2">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500/80" />
            <span>{renderInline(item)}</span>
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${idx}`);
      return;
    }

    // Horizontal rule ---
    if (/^[-*_]{3,}$/.test(line)) {
      flushList(`hr-${idx}`);
      elements.push(
        <hr key={`hr-${idx}`} className="my-3 border-slate-200/70 dark:border-slate-800/80" />
      );
      return;
    }

    // Headings # / ## / ###
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushList(`h-${idx}`);
      const level = hMatch[1].length;
      const headingText = hMatch[2].replace(/\*\*/g, '').trim();
      elements.push(
        <div
          key={`h-${idx}`}
          className={
            level === 1
              ? 'pt-1 text-[15px] font-bold text-slate-900 dark:text-white'
              : 'pt-2 text-[14px] font-bold text-slate-900 dark:text-slate-100'
          }
        >
          {headingText}
        </div>
      );
      return;
    }

    // Bullet item - / * / •
    const liMatch = line.match(/^[-*•]\s+(.+)$/);
    if (liMatch) {
      listItems.push(liMatch[1]);
      return;
    }

    // Numbered item 1.
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushList(`ol-${idx}`);
      elements.push(
        <p key={`p-${idx}`} className="leading-[1.78]">
          {renderInline(line)}
        </p>
      );
      return;
    }

    flushList(`p-${idx}`);
    elements.push(
      <p key={`p-${idx}`} className="leading-[1.78]">
        {renderInline(line)}
      </p>
    );
  });

  flushList('end');

  return (
    <div className={`space-y-2.5 text-[13.5px] text-slate-700 dark:text-slate-300 ${className}`}>
      {elements}
    </div>
  );
}
