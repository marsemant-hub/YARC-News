export const CATEGORY_META = {
  all: { label: '全部情报', badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300', dot: 'bg-sky-500' },
  labs: { label: '一线实验室', badge: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300', dot: 'bg-indigo-500' },
  media: { label: '全球媒体', badge: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300', dot: 'bg-sky-500' },
  community: { label: '开源社区', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-500' },
  papers: { label: '前沿论文', badge: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500' },
  chinese: { label: '中文精选', badge: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', dot: 'bg-rose-500' },
};

export const TOPIC_META = {
  release: { label: '模型发布', emoji: '🚀', color: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300' },
  agent: { label: 'Agent & 编程', emoji: '🤖', color: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300' },
  llm: { label: '大模型核心', emoji: '🧠', color: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300' },
  multimodal: { label: '多模态视听', emoji: '🎬', color: 'bg-fuchsia-50 text-fuchsia-700 dark:bg-fuchsia-500/15 dark:text-fuchsia-300' },
  opensource: { label: '开源工具', emoji: '🛠️', color: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' },
  business: { label: '商业与算力', emoji: '💰', color: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300' },
  paper: { label: '硬核论文', emoji: '📄', color: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300' },
};

export const SIGNAL_META = {
  S: {
    label: 'S 重磅',
    short: 'S',
    cls: 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-2xs',
  },
  A: {
    label: 'A 重点',
    short: 'A',
    cls: 'bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300 border border-sky-500/25',
  },
  B: {
    label: 'B 常规',
    short: 'B',
    cls: 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
  },
};

export function formatRelativeTime(timestamp, compact = false) {
  if (!timestamp) return compact ? '-' : '未知时间';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return compact ? '刚刚' : '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return compact ? `${diffMin}m` : `${diffMin} 分钟前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return compact ? `${diffHour}h` : `${diffHour} 小时前`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return compact ? `${diffDay}d` : `${diffDay} 天前`;
  const d = new Date(timestamp);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatClockTime(timestamp) {
  if (!timestamp) return '尚未同步';
  const d = new Date(timestamp);
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatCountdown(targetTs) {
  if (!targetTs) return '';
  const diffSec = Math.max(0, Math.floor((targetTs - Date.now()) / 1000));
  if (diffSec <= 0) return '即将更新';
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 1) return `${mins} 分后自动更新`;
  return `${secs} 秒后自动更新`;
}

export function formatStarCount(num) {
  const n = Number(num || 0);
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

export function getGoogleTranslateUrl(url) {
  if (!url) return '';
  return `https://translate.google.com/translate?sl=auto&tl=zh-CN&u=${encodeURIComponent(url)}`;
}

import { handleCloudApi, isApkMode, isCloudMode } from './cloudAdapter.js';

export { isApkMode, isCloudMode };

export async function apiFetch(path, options = {}) {
  if (isCloudMode()) {
    return handleCloudApi(path, options);
  }
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}
