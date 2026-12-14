import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  RefreshCw,
  Search,
  ExternalLink,
  Code2,
  Brain,
  Unlock,
  Coins,
  Zap,
  Sparkles,
  CheckSquare,
  Square,
  X,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
} from 'lucide-react';
import { apiFetch, formatRelativeTime } from '../utils.js';

const DIMENSIONS = [
  { id: 'intelligence', label: '综合智力榜', icon: Trophy, desc: 'Artificial Analysis 综合智力指数（跨推理、编程、知识与 Agent 综合评定）', unit: '分' },
  { id: 'coding', label: '编程与 Agent', icon: Code2, desc: '综合 FrontierCode、TerminalBench 与自动化任务得分', unit: '%' },
  { id: 'reasoning', label: '前沿推理榜', icon: Brain, desc: '综合人类最后考试 (HLE)、GPQA Diamond 与高难逻辑测试', unit: '%' },
  { id: 'open', label: '开源模型榜', icon: Unlock, desc: '仅限开放权重（Open Weights）大模型综合能力排行', unit: '分' },
  { id: 'value', label: '极致性价比', icon: Coins, desc: '高智力段位（>=38分）下每美元 API 成本获得的综合能力性价比', unit: '指数' },
  { id: 'speed', label: '极速生成榜', icon: Zap, desc: '高能力段位（>=38分）模型实测每秒输出 Token 速率', unit: 'tok/s' },
];

function formatContext(tokens) {
  if (!tokens) return '-';
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(tokens % 1_000_000 === 0 ? 0 : 1)}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
  return String(tokens);
}

function formatPrice(val) {
  if (val === null || val === undefined) return '-';
  const n = Number(val);
  if (n === 0) return '$0';
  if (n < 1) return `$${n.toFixed(2)}`;
  if (n < 10) return `$${Number(n.toFixed(2))}`;
  return `$${Number(n.toFixed(1))}`;
}

function mapCreatorToNewsEntity(creator) {
  if (!creator) return '';
  const c = creator.toLowerCase();
  if (c.includes('openai')) return 'OpenAI';
  if (c.includes('anthropic')) return 'Anthropic';
  if (c.includes('google')) return 'Google';
  if (c.includes('deepseek')) return 'DeepSeek';
  if (c.includes('alibaba') || c.includes('qwen')) return 'Qwen';
  if (c.includes('meta')) return 'Meta';
  if (c.includes('xai')) return 'xAI';
  if (c.includes('nvidia')) return 'NVIDIA';
  if (c.includes('mistral')) return 'Mistral';
  if (c.includes('minimax')) return 'MiniMax';
  if (c.includes('zhipu') || c.includes('z ai')) return 'Zhipu/GLM';
  if (c.includes('moonshot') || c.includes('kimi')) return 'Kimi/Moonshot';
  if (c.includes('bytedance')) return 'ByteDance';
  if (c.includes('cohere')) return 'Cohere';
  return '';
}

const SORT_COLUMNS = [
  { id: 'intelligence', label: '综合智力分', short: '智力', defaultDir: 'desc' },
  { id: 'coding', label: '编程/Agent', short: '编程', defaultDir: 'desc' },
  { id: 'reasoning', label: '前沿推理', short: '推理', defaultDir: 'desc' },
  { id: 'price', label: 'API 价格', short: '价格', defaultDir: 'asc' },
  { id: 'speed', label: '速度', short: '速度', defaultDir: 'desc' },
  { id: 'context', label: '上下文', short: '上下文', defaultDir: 'desc' },
];

function getMetricValue(m, field) {
  if (field === 'coding') return m.codingScore ?? null;
  if (field === 'reasoning') return m.reasoningScore ?? null;
  if (field === 'speed') return m.outputSpeed ?? null;
  if (field === 'context') return m.contextWindow ?? null;
  if (field === 'value') return m.valueScore ?? null;
  if (field === 'price') {
    if (m.priceBlended != null) return m.priceBlended;
    if (m.priceInput != null && m.priceOutput != null) return (m.priceInput * 3 + m.priceOutput) / 4;
    return m.priceInput ?? m.priceOutput ?? null;
  }
  return m.intelligenceIndex ?? null;
}

export default function LeaderboardView({ pureMode = false, onJumpToEntityNews }) {
  const [dimension, setDimension] = useState('intelligence');
  const [sortField, setSortField] = useState(null);
  const [sortDir, setSortDir] = useState('desc');
  const [license, setLicense] = useState('all');
  const [creator, setCreator] = useState('');
  const [search, setSearch] = useState('');
  const [dedupe, setDedupe] = useState(true);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        dimension,
        license,
        dedupe: dedupe ? '1' : '0',
        limit: '100',
      });
      if (creator) params.set('creator', creator);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiFetch(`/api/leaderboard?${params.toString()}`);
      setData(res);
    } catch (err) {
      setError(err.message || '加载排行榜失败');
    } finally {
      setLoading(false);
    }
  }, [dimension, license, creator, search, dedupe]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSync = async () => {
    setSyncing(true);
    setError('');
    try {
      await apiFetch('/api/leaderboard/sync', { method: 'POST' });
      await loadData();
    } catch (err) {
      setError(`同步榜单失败：${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const activeDimMeta = DIMENSIONS.find((d) => d.id === dimension) || DIMENSIONS[0];
  const rawModels = data?.models || [];
  const defaultField =
    dimension === 'coding'
      ? 'coding'
      : dimension === 'reasoning'
      ? 'reasoning'
      : dimension === 'speed'
      ? 'speed'
      : dimension === 'value'
      ? 'value'
      : 'intelligence';
  const activeSortField = sortField || defaultField;
  const activeSortDir = sortField ? sortDir : 'desc';

  const handleColumnSort = (colId) => {
    const colMeta = SORT_COLUMNS.find((c) => c.id === colId);
    if (!colMeta) return;
    if (activeSortField === colId) {
      setSortField(colId);
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(colId);
      setSortDir(colMeta.defaultDir);
    }
  };

  const models = useMemo(() => {
    if (!sortField) return rawModels;
    const copy = [...rawModels].sort((a, b) => {
      const va = getMetricValue(a, sortField);
      const vb = getMetricValue(b, sortField);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      const diff = sortDir === 'asc' ? va - vb : vb - va;
      if (diff !== 0) return diff;
      return (b.intelligenceIndex || 0) - (a.intelligenceIndex || 0);
    });
    return copy.map((m, idx) => ({ ...m, rank: idx + 1 }));
  }, [rawModels, sortField, sortDir]);

  const top3 = models.slice(0, 3);
  const maxPrimaryScore = Math.max(
    1,
    ...models.map((m) => getMetricValue(m, activeSortField) || 0)
  );

  const formatActivePrimary = (m) => {
    if (activeSortField === 'coding') {
      return m.codingScore != null ? { value: m.codingScore.toFixed(1), unit: '%' } : { value: '-', unit: '' };
    }
    if (activeSortField === 'reasoning') {
      return m.reasoningScore != null ? { value: m.reasoningScore.toFixed(1), unit: '%' } : { value: '-', unit: '' };
    }
    if (activeSortField === 'speed') {
      return m.outputSpeed != null ? { value: String(m.outputSpeed), unit: 't/s' } : { value: '-', unit: '' };
    }
    if (activeSortField === 'context') {
      return { value: formatContext(m.contextWindow), unit: '' };
    }
    if (activeSortField === 'price') {
      return m.priceInput != null || m.priceOutput != null
        ? { value: `${formatPrice(m.priceInput)}/${formatPrice(m.priceOutput)}`, unit: '' }
        : { value: '-', unit: '' };
    }
    if (activeSortField === 'value') {
      return m.valueScore != null ? { value: String(m.valueScore), unit: '指数' } : { value: '-', unit: '' };
    }
    return m.intelligenceIndex != null ? { value: m.intelligenceIndex.toFixed(1), unit: '分' } : { value: '-', unit: '' };
  };

  const renderSortIcon = (colId) => {
    if (activeSortField !== colId) {
      return <ArrowUpDown className="h-3 w-3 opacity-35" />;
    }
    return activeSortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    );
  };

  const medalStyles = [
    {
      ring: 'border-amber-300/90 bg-gradient-to-br from-amber-50/90 via-white to-white dark:border-amber-500/40 dark:from-amber-950/30 dark:via-[#101725] dark:to-[#101725]',
      badge: 'bg-gradient-to-r from-amber-500 to-yellow-500 text-white',
      label: '🥇 NO.1',
    },
    {
      ring: 'border-slate-300/90 bg-gradient-to-br from-slate-50 via-white to-white dark:border-slate-600/60 dark:from-slate-800/40 dark:via-[#101725] dark:to-[#101725]',
      badge: 'bg-slate-500 text-white',
      label: '🥈 NO.2',
    },
    {
      ring: 'border-orange-300/80 bg-gradient-to-br from-orange-50/70 via-white to-white dark:border-orange-500/35 dark:from-orange-950/25 dark:via-[#101725] dark:to-[#101725]',
      badge: 'bg-orange-600 text-white',
      label: '🥉 NO.3',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm">
              <Trophy className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 dark:text-white">
                  全球大模型权威排行榜
                </h1>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  自动实时同步
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {activeDimMeta.desc} · 数据来源：
                <a
                  href={data?.sourceUrl || 'https://artificialanalysis.ai/leaderboards/models'}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-0.5 inline-flex items-center gap-0.5 text-sky-600 hover:underline dark:text-sky-400"
                >
                  Artificial Analysis
                  <ExternalLink className="h-3 w-3" />
                </a>
                {data?.updatedAt > 0 && ` · 上次同步 ${formatRelativeTime(data.updatedAt)}`}
              </p>
            </div>
          </div>

          {!pureMode && (
            <button
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? '正在同步最新榜单…' : '立即刷新榜单'}
            </button>
          )}
        </div>

        {/* 6 Dimension Tabs */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {DIMENSIONS.map((dim) => {
            const Icon = dim.icon;
            const active = dimension === dim.id;
            return (
              <button
                key={dim.id}
                onClick={() => {
                  setDimension(dim.id);
                  setSortField(null);
                  setSortDir('desc');
                  if (dim.id === 'open') setLicense('all');
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs dark:bg-sky-500 dark:text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {dim.label}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Top 3 Podium Cards (compact 2-row height) */}
      {!loading && top3.length > 0 && (
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          {top3.map((m, i) => {
            const style = medalStyles[i];
            const primary = formatActivePrimary(m);
            const newsEntity = mapCreatorToNewsEntity(m.creator);
            return (
              <div
                key={m.id}
                className={`rounded-xl border px-3 py-2.5 shadow-2xs ${style.ring}`}
              >
                {/* Row 1: Rank badge + Model Name + Score */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${style.badge}`}>
                      {style.label}
                    </span>
                    <span className="truncate text-[13px] font-bold text-slate-900 dark:text-white">
                      {m.name}
                    </span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className={`leading-none font-extrabold tracking-tight text-slate-900 dark:text-white ${activeSortField === 'price' ? 'text-[13.5px]' : 'text-[17px]'}`}>
                      {primary.value}
                    </span>
                    {primary.unit && (
                      <span className="ml-0.5 text-[10px] font-medium text-slate-400">
                        {primary.unit}
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 2: Creator · Context + Tags + Price/Speed */}
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <div className="flex min-w-0 items-center gap-1.5 truncate">
                    <span
                      className="inline-block h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: m.creatorColor }}
                    />
                    {newsEntity && onJumpToEntityNews ? (
                      <button
                        onClick={() => onJumpToEntityNews(newsEntity)}
                        className="truncate font-medium hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                        title={`查看 ${m.creator} 最新 AI 资讯`}
                      >
                        {m.creator}
                      </button>
                    ) : (
                      <span className="truncate font-medium">{m.creator}</span>
                    )}
                    <span className="shrink-0">· {formatContext(m.contextWindow)}</span>
                    {m.isOpenWeights && (
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1 py-0 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                        开源
                      </span>
                    )}
                    {m.isReasoning && (
                      <span className="shrink-0 rounded bg-violet-500/15 px-1 py-0 text-[9.5px] font-semibold text-violet-700 dark:text-violet-300">
                        推理
                      </span>
                    )}
                  </div>

                  <div className="shrink-0 text-[10.5px] text-slate-400 tabular-nums">
                    {formatPrice(m.priceInput)}/{formatPrice(m.priceOutput)}
                    {m.outputSpeed ? ` · ${m.outputSpeed} t/s` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filters & Controls (hidden in pure APK reading mode) */}
      {!pureMode && (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Search + License */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索模型名或厂商…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-7 pl-8 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {dimension !== 'open' && (
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs dark:bg-slate-800">
                {[
                  { id: 'all', label: '全部' },
                  { id: 'open', label: '🔓 开源' },
                  { id: 'closed', label: '🔒 闭源' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setLicense(opt.id)}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      license === opt.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <button
              onClick={() => setDedupe((d) => !d)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              title="同一模型存在 Max/High/Medium 多个推理档位时，仅保留最高分代表版本"
            >
              {dedupe ? (
                <CheckSquare className="h-3.5 w-3.5 text-sky-500" />
              ) : (
                <Square className="h-3.5 w-3.5 text-slate-400" />
              )}
              按模型系列去重
            </button>
          </div>

          <div className="text-xs text-slate-400 tabular-nums">
            共 {data?.total || 0} 个上榜模型
          </div>
        </div>

        {/* Creator Filter Pills */}
        {data?.creators?.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
            <button
              onClick={() => setCreator('')}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                !creator
                  ? 'bg-slate-900 text-white dark:bg-sky-500'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              全部厂商
            </button>
            {data.creators.map((c) => (
              <button
                key={c.name}
                onClick={() => setCreator(creator === c.name ? '' : c.name)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  creator === c.name
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Main Leaderboard Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-[#101725]">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-10 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            ))}
          </div>
        ) : models.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            <Sparkles className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-700" />
            {data?.updatedAt === 0 ? (
              <div>
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  正在首次拉取全球大模型实时榜单…
                </p>
                <button
                  onClick={handleSync}
                  className="mt-3 rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
                >
                  立即拉取榜单
                </button>
              </div>
            ) : (
              '当前筛选条件下暂无匹配模型'
            )}
          </div>
        ) : (
          <>
            {/* Compact Mobile / APK List (with clickable column sort bar!) */}
            <div className={pureMode ? '' : 'md:hidden'}>
              {/* Clickable Mobile Sort Header Bar */}
              <div className="flex items-center justify-between gap-1 overflow-x-auto border-b border-slate-200/80 bg-slate-50/90 px-2.5 py-1.5 no-scrollbar dark:border-slate-800 dark:bg-slate-900/60">
                {SORT_COLUMNS.map((col) => {
                  const isActive = activeSortField === col.id;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => handleColumnSort(col.id)}
                      className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                        isActive
                          ? col.id === 'speed'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                          : 'text-slate-500 hover:bg-slate-200/60 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{col.short}</span>
                      {renderSortIcon(col.id)}
                    </button>
                  );
                })}
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {models.map((m) => {
                  const primary = formatActivePrimary(m);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center gap-2.5 px-3 py-2"
                    >
                      {/* Compact Rank */}
                      <div className="w-6 shrink-0 text-center text-[11px] font-bold tabular-nums">
                        {m.rank === 1 ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] text-white">
                            1
                          </span>
                        ) : m.rank === 2 ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-400 text-[10px] text-white">
                            2
                          </span>
                        ) : m.rank === 3 ? (
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-[10px] text-white">
                            3
                          </span>
                        ) : (
                          <span className="text-slate-400">{m.rank}</span>
                        )}
                      </div>

                      {/* Model Name + Creator/Meta in 2 tight lines */}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] leading-snug font-semibold text-slate-900 dark:text-slate-100">
                          {m.name}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[10.5px] text-slate-400">
                          <span
                            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: m.creatorColor }}
                          />
                          <span className="truncate text-slate-500 dark:text-slate-400">{m.creator}</span>
                          {m.isOpenWeights && (
                            <span className="shrink-0 rounded bg-emerald-500/15 px-1 text-[9.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                              开源
                            </span>
                          )}
                          {m.isReasoning && (
                            <span className="shrink-0 rounded bg-violet-500/15 px-1 text-[9.5px] font-medium text-violet-700 dark:text-violet-300">
                              推理
                            </span>
                          )}
                          {activeSortField !== 'coding' && m.codingScore != null && (
                            <span className="shrink-0 tabular-nums">· 编程 {m.codingScore.toFixed(0)}%</span>
                          )}
                          {activeSortField === 'coding' && m.intelligenceIndex != null && (
                            <span className="shrink-0 tabular-nums">· 智力 {m.intelligenceIndex.toFixed(1)}</span>
                          )}
                        </div>
                      </div>

                      {/* Right Primary Metric (matches active sorted column!) + Secondary Speed / Intelligence */}
                      <div className="w-[84px] shrink-0 text-right tabular-nums">
                        <div
                          className={`leading-snug font-bold ${
                            activeSortField === 'price' ? 'text-[11.5px]' : 'text-[13.5px]'
                          } ${
                            activeSortField === 'speed'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}
                        >
                          {primary.value}
                          {primary.unit && (
                            <span className="ml-0.5 text-[9.5px] font-normal text-slate-400">
                              {primary.unit}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10.5px] leading-tight text-slate-400">
                          {activeSortField === 'speed' ? (
                            m.intelligenceIndex != null ? (
                              <span>智力 {m.intelligenceIndex.toFixed(1)}</span>
                            ) : (
                              <span>-</span>
                            )
                          ) : m.outputSpeed != null ? (
                            <span className="font-medium text-emerald-600/90 dark:text-emerald-400/90">
                              {m.outputSpeed} t/s
                            </span>
                          ) : (
                            <span>-</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Desktop Full Table (clickable sortable column headers!) */}
            {!pureMode && (
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
                    <th className="w-12 px-3 py-2 text-center">排名</th>
                    <th className="px-3 py-2">模型 / 厂商</th>
                    <th className="w-36 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('intelligence')}
                        className={`inline-flex items-center gap-1 transition hover:text-sky-600 dark:hover:text-sky-400 ${
                          activeSortField === 'intelligence' ? 'text-sky-600 dark:text-sky-400' : ''
                        }`}
                      >
                        <span>综合智力分</span>
                        {renderSortIcon('intelligence')}
                      </button>
                    </th>
                    <th className="w-24 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('coding')}
                        className={`inline-flex items-center gap-1 transition hover:text-sky-600 dark:hover:text-sky-400 ${
                          activeSortField === 'coding' ? 'text-sky-600 dark:text-sky-400' : ''
                        }`}
                      >
                        <span>编程/Agent</span>
                        {renderSortIcon('coding')}
                      </button>
                    </th>
                    <th className="w-24 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('reasoning')}
                        className={`inline-flex items-center gap-1 transition hover:text-sky-600 dark:hover:text-sky-400 ${
                          activeSortField === 'reasoning' ? 'text-sky-600 dark:text-sky-400' : ''
                        }`}
                      >
                        <span>前沿推理</span>
                        {renderSortIcon('reasoning')}
                      </button>
                    </th>
                    <th className="w-28 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('price')}
                        className={`inline-flex items-center gap-1 transition hover:text-sky-600 dark:hover:text-sky-400 ${
                          activeSortField === 'price' ? 'text-sky-600 dark:text-sky-400' : ''
                        }`}
                      >
                        <span>API 价格</span>
                        {renderSortIcon('price')}
                      </button>
                    </th>
                    <th className="w-24 px-3 py-2">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('speed')}
                        className={`inline-flex items-center gap-1 transition hover:text-emerald-600 dark:hover:text-emerald-400 ${
                          activeSortField === 'speed' ? 'text-emerald-600 dark:text-emerald-400' : ''
                        }`}
                      >
                        <span>速度</span>
                        {renderSortIcon('speed')}
                      </button>
                    </th>
                    <th className="w-20 px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleColumnSort('context')}
                        className={`inline-flex items-center justify-end gap-1 transition hover:text-sky-600 dark:hover:text-sky-400 ${
                          activeSortField === 'context' ? 'text-sky-600 dark:text-sky-400' : ''
                        }`}
                      >
                        <span>上下文</span>
                        {renderSortIcon('context')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {models.map((m) => {
                    const pct = Math.min(100, Math.round(((m.intelligenceIndex || 0) / Math.max(65, maxPrimaryScore)) * 100));
                    const newsEntity = mapCreatorToNewsEntity(m.creator);
                    return (
                      <tr
                        key={m.id}
                        className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                      >
                        {/* Rank */}
                        <td className="px-3 py-2 text-center font-bold tabular-nums">
                          {m.rank === 1 ? (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-amber-500 text-[10px] text-white">
                              1
                            </span>
                          ) : m.rank === 2 ? (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-400 text-[10px] text-white">
                              2
                            </span>
                          ) : m.rank === 3 ? (
                            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-[10px] text-white">
                              3
                            </span>
                          ) : (
                            <span className="text-slate-400">{m.rank}</span>
                          )}
                        </td>

                        {/* Model & Creator (compact 2 lines max) */}
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-slate-900 dark:text-slate-100">
                              {m.name}
                            </span>
                            {m.isOpenWeights && (
                              <span className="shrink-0 rounded bg-emerald-500/15 px-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                开源
                              </span>
                            )}
                            {m.isReasoning && (
                              <span className="shrink-0 rounded bg-violet-500/15 px-1 text-[10px] font-medium text-violet-700 dark:text-violet-300">
                                推理
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span
                              className="inline-block h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: m.creatorColor }}
                            />
                            {newsEntity && onJumpToEntityNews ? (
                              <button
                                onClick={() => onJumpToEntityNews(newsEntity)}
                                className="hover:text-sky-600 hover:underline dark:hover:text-sky-400"
                                title={`点击查看 ${m.creator} 相关最新 AI 资讯`}
                              >
                                {m.creator}
                              </button>
                            ) : (
                              <span>{m.creator}</span>
                            )}
                          </div>
                        </td>

                        {/* Intelligence Index with bar */}
                        <td className="px-3 py-2 tabular-nums">
                          {m.intelligenceIndex != null ? (
                            <div>
                              <div className="flex items-center justify-between">
                                <span
                                  className={`font-bold ${
                                    activeSortField === 'intelligence'
                                      ? 'text-sky-600 dark:text-sky-400'
                                      : 'text-slate-800 dark:text-slate-200'
                                  }`}
                                >
                                  {m.intelligenceIndex.toFixed(1)}
                                </span>
                                {dimension === 'value' && m.valueScore != null && (
                                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    性价比 {m.valueScore}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Coding / Agent */}
                        <td className="px-3 py-2 tabular-nums">
                          {m.codingScore != null ? (
                            <span
                              className={
                                activeSortField === 'coding'
                                  ? 'font-bold text-sky-600 dark:text-sky-400'
                                  : 'font-medium text-slate-700 dark:text-slate-300'
                              }
                            >
                              {m.codingScore.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Reasoning */}
                        <td className="px-3 py-2 tabular-nums">
                          {m.reasoningScore != null ? (
                            <span
                              className={
                                activeSortField === 'reasoning'
                                  ? 'font-bold text-sky-600 dark:text-sky-400'
                                  : 'font-medium text-slate-700 dark:text-slate-300'
                              }
                            >
                              {m.reasoningScore.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* API Price */}
                        <td
                          className={`px-3 py-2 text-[11px] tabular-nums ${
                            activeSortField === 'price'
                              ? 'font-bold text-sky-600 dark:text-sky-400'
                              : 'text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m.priceInput != null || m.priceOutput != null ? (
                            <span>
                              {formatPrice(m.priceInput)}{' '}
                              <span className="text-slate-400">/</span>{' '}
                              {formatPrice(m.priceOutput)}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Speed */}
                        <td className="px-3 py-2 tabular-nums">
                          {m.outputSpeed != null ? (
                            <span
                              className={
                                activeSortField === 'speed'
                                  ? 'font-bold text-emerald-600 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-300'
                              }
                            >
                              {m.outputSpeed} <span className="text-[10px] text-slate-400">t/s</span>
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        {/* Context */}
                        <td
                          className={`px-3 py-2 text-right text-[11px] tabular-nums ${
                            activeSortField === 'context'
                              ? 'font-bold text-sky-600 dark:text-sky-400'
                              : 'font-medium text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatContext(m.contextWindow)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
