import React, { useEffect, useState } from 'react';
import {
  X,
  Globe,
  Rss,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  Loader2,
  Wifi,
} from 'lucide-react';
import { apiFetch, CATEGORY_META, formatRelativeTime } from '../utils.js';

const LLM_PRESETS = [
  {
    name: 'Anthropic Claude Opus 5.5 (官方原生)',
    format: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-opus-5.5',
  },
  {
    name: 'Claude Opus 5.5 (OpenAI 兼容中转)',
    format: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'anthropic/claude-opus-5.5',
  },
  {
    name: 'DeepSeek',
    format: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    name: 'Gemini (OpenAI 兼容)',
    format: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
  {
    name: 'OpenAI',
    format: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    name: '本地 Ollama',
    format: 'openai',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen2.5:7b',
  },
];

export default function SettingsModal({
  open,
  initialTab = 'general',
  settings,
  onClose,
  onSettingsSaved,
  onSourcesChanged,
}) {
  const [tab, setTab] = useState(initialTab);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');

  // Proxy test
  const [testingProxy, setTestingProxy] = useState(false);
  const [proxyTestResult, setProxyTestResult] = useState(null);

  // LLM test
  const [testingLlm, setTestingLlm] = useState(false);
  const [llmTestResult, setLlmTestResult] = useState(null);

  // Sources
  const [sources, setSources] = useState([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [newSource, setNewSource] = useState({
    name: '',
    url: '',
    category: 'media',
    lang: 'en',
  });
  const [addingSource, setAddingSource] = useState(false);
  const [sourceError, setSourceError] = useState('');

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setForm({ ...settings });
      setSaveMsg('');
      setProxyTestResult(null);
      setLlmTestResult(null);
      loadSources();
    }
  }, [open, initialTab, settings]);

  const loadSources = async () => {
    setLoadingSources(true);
    try {
      const data = await apiFetch('/api/sources');
      setSources(data.sources || []);
    } catch {
      // ignore
    } finally {
      setLoadingSources(false);
    }
  };

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg('');
    try {
      const updated = await apiFetch('/api/settings', {
        method: 'PUT',
        body: form,
      });
      onSettingsSaved(updated);
      setSaveMsg('设置已保存并立即生效');
    } catch (err) {
      setSaveMsg(`保存失败：${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTestProxy = async () => {
    setTestingProxy(true);
    setProxyTestResult(null);
    try {
      const res = await apiFetch('/api/settings/test-proxy', {
        method: 'POST',
        body: {
          proxy_mode: form.proxy_mode,
          proxy_url: form.proxy_url,
        },
      });
      setProxyTestResult({
        ok: res.ok,
        text: `连通成功 (${res.latencyMs}ms) · 当前通道：${res.activeProxy}`,
      });
    } catch (err) {
      setProxyTestResult({
        ok: false,
        text: `连接失败：${err.message}`,
      });
    } finally {
      setTestingProxy(false);
    }
  };

  const handleTestLlm = async () => {
    setTestingLlm(true);
    setLlmTestResult(null);
    try {
      const res = await apiFetch('/api/settings/test-llm', {
        method: 'POST',
        body: {
          llm_provider_format: form.llm_provider_format,
          llm_base_url: form.llm_base_url,
          llm_api_key: form.llm_api_key,
          llm_model: form.llm_model,
          worker_url: form.worker_url,
        },
      });
      setLlmTestResult({ ok: true, text: `模型回复：${res.reply}` });
    } catch (err) {
      setLlmTestResult({ ok: false, text: err.message });
    } finally {
      setTestingLlm(false);
    }
  };

  const handleToggleSource = async (source) => {
    try {
      await apiFetch(`/api/sources/${encodeURIComponent(source.id)}`, {
        method: 'PATCH',
        body: { enabled: !source.enabled },
      });
      await loadSources();
      onSourcesChanged?.();
    } catch {
      // ignore
    }
  };

  const handleAddSource = async (e) => {
    e.preventDefault();
    if (!newSource.name.trim() || !newSource.url.trim()) {
      setSourceError('请填写名称和 RSS/Atom 链接');
      return;
    }
    setAddingSource(true);
    setSourceError('');
    try {
      await apiFetch('/api/sources', {
        method: 'POST',
        body: newSource,
      });
      setNewSource({ name: '', url: '', category: 'media', lang: 'en' });
      await loadSources();
      onSourcesChanged?.();
    } catch (err) {
      setSourceError(err.message);
    } finally {
      setAddingSource(false);
    }
  };

  const handleDeleteSource = async (id) => {
    try {
      await apiFetch(`/api/sources/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadSources();
      onSourcesChanged?.();
    } catch (err) {
      setSourceError(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#111827]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            平台设置与全球信源管理
          </h2>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-slate-200 bg-slate-50/70 px-5 pt-2 dark:border-slate-800 dark:bg-slate-900/50">
          {[
            { id: 'general', label: '常规与网络代理', icon: Globe },
            { id: 'sources', label: `全球信源 (${sources.length})`, icon: Rss },
            { id: 'llm', label: 'AI 晨报与精读 (可选)', icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                  active
                    ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'general' && (
            <div className="space-y-5">
              {/* Auto refresh interval */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  后台自动更新频率
                </label>
                <select
                  value={form.refresh_interval_minutes || '10'}
                  onChange={(e) => setForm({ ...form, refresh_interval_minutes: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="5">每 5 分钟自动抓取一次（实时高频追踪）</option>
                  <option value="10">每 10 分钟自动抓取一次（推荐）</option>
                  <option value="20">每 20 分钟自动抓取一次</option>
                  <option value="30">每 30 分钟自动抓取一次</option>
                  <option value="60">每 60 分钟自动抓取一次</option>
                </select>
              </div>

              {/* English article click behavior */}
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  点击英文资讯标题时的打开方式
                </label>
                <select
                  value={form.open_mode || 'reader'}
                  onChange={(e) => setForm({ ...form, open_mode: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="reader">打开站内中文翻译阅读器（推荐，支持纯中文/中英对照）</option>
                  <option value="google_translate">新标签页通过 Google 整页翻译打开原网站</option>
                  <option value="original">直接打开英文原网页</option>
                </select>
              </div>

              {/* Auto translate */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div>
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    自动免费中文翻译（无需 API Key）
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    后台抓取到英文资讯后自动翻译标题与摘要，并缓存到本地数据库
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.auto_translate === 'true'}
                  onChange={(e) =>
                    setForm({ ...form, auto_translate: e.target.checked ? 'true' : 'false' })
                  }
                  className="h-4 w-4 accent-sky-500"
                />
              </div>

              {/* Show English subtitle in feed */}
              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div>
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    列表同时显示英文原标题
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    默认关闭以保持极简纯中文扫读体验；开启后会在中文标题下方附带英文原题
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.display_lang === 'bilingual'}
                  onChange={(e) =>
                    setForm({ ...form, display_lang: e.target.checked ? 'bilingual' : 'zh' })
                  }
                  className="h-4 w-4 accent-sky-500"
                />
              </div>

              {/* Access Screening & Blocked Domains */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                      自动甄别并过滤反爬 / 付费墙 / 不可访问站点
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      自动屏蔽 Reuters、WSJ、Bloomberg、FT、NYT、X 登录墙以及检测到人机验证拦截的外部站点
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.hide_restricted !== 'false'}
                    onChange={(e) =>
                      setForm({ ...form, hide_restricted: e.target.checked ? 'true' : 'false' })
                    }
                    className="h-4 w-4 accent-sky-500"
                  />
                </div>

                <div className="mt-3">
                  <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    自定义屏蔽域名（每行一个，也可在文章卡片点击「屏蔽此站」快速加入）
                  </label>
                  <textarea
                    rows={3}
                    value={form.blocked_domains || ''}
                    onChange={(e) => setForm({ ...form, blocked_domains: e.target.value })}
                    placeholder={'例如：\nreuters.com\nexample.com'}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Cloud Worker URL for live cold-article reading & mobile Claude proxy */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  云端实时阅读接口（Cloudflare Worker 地址，手机/云端版可选）
                </label>
                <p className="mb-2 text-[11px] text-slate-500 dark:text-slate-400">
                  部署到云端或手机 APK 后，填入你的 Worker 地址（如 https://yarc-news-worker.xxx.workers.dev），即可支持任意冷门文章实时现抓现翻与调用 Claude。
                </p>
                <input
                  type="url"
                  value={form.worker_url || ''}
                  onChange={(e) => setForm({ ...form, worker_url: e.target.value })}
                  placeholder="https://yarc-news-worker.your-subdomain.workers.dev"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>

              {/* Network Proxy */}
              <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-sm font-medium text-slate-800 dark:text-slate-100">
                    <Wifi className="h-4 w-4 text-sky-500" />
                    海外信源网络代理设置
                  </div>
                  <span className="text-[11px] text-slate-400">
                    系统检测：{settings.detected_system_proxy || '未开启系统代理'}
                  </span>
                </div>
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  抓取 OpenAI、Anthropic、Reddit、TechCrunch 和免费翻译时，如在大陆网络环境建议开启“自动检测系统代理”或手动填入 Clash/v2ray HTTP 端口。
                </p>

                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'auto', label: '自动检测系统代理' },
                    { id: 'custom', label: '手动指定代理' },
                    { id: 'direct', label: '直连（不使用代理）' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setForm({ ...form, proxy_mode: opt.id })}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                        (form.proxy_mode || 'auto') === opt.id
                          ? 'border-sky-500 bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {form.proxy_mode === 'custom' && (
                  <div className="mt-3">
                    <input
                      type="text"
                      value={form.proxy_url || ''}
                      onChange={(e) => setForm({ ...form, proxy_url: e.target.value })}
                      placeholder="例如：http://127.0.0.1:7890"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}

                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTestProxy}
                    disabled={testingProxy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {testingProxy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    测试海外连通性
                  </button>
                  {proxyTestResult && (
                    <span
                      className={`text-xs ${
                        proxyTestResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                      }`}
                    >
                      {proxyTestResult.text}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'sources' && (
            <div className="space-y-4">
              {/* Add custom RSS form */}
              <form
                onSubmit={handleAddSource}
                className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-900/50"
              >
                <div className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  添加自定义全球 RSS / Atom 信源
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="信源名称（如 SemiAnalysis）"
                    value={newSource.name}
                    onChange={(e) => setNewSource({ ...newSource, name: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="url"
                    placeholder="RSS / Atom URL（https://...）"
                    value={newSource.url}
                    onChange={(e) => setNewSource({ ...newSource, url: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={newSource.category}
                      onChange={(e) => setNewSource({ ...newSource, category: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="labs">一线实验室</option>
                      <option value="media">全球科技媒体</option>
                      <option value="community">开源与社区</option>
                      <option value="papers">前沿论文</option>
                      <option value="chinese">中文精选</option>
                    </select>
                    <select
                      value={newSource.lang}
                      onChange={(e) => setNewSource({ ...newSource, lang: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    >
                      <option value="en">英文源（自动翻译）</option>
                      <option value="zh">中文源</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={addingSource}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    添加信源
                  </button>
                </div>
                {sourceError && <p className="mt-1.5 text-xs text-rose-500">{sourceError}</p>}
              </form>

              {/* Sources list */}
              {loadingSources ? (
                <div className="py-8 text-center text-xs text-slate-400">加载信源列表中…</div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {sources.map((s) => {
                    const cat = CATEGORY_META[s.category] || CATEGORY_META.media;
                    return (
                      <div key={s.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                              {s.name}
                            </span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${cat.badge}`}>
                              {cat.label}
                            </span>
                            {s.last_status === 'ok' && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" />
                                {s.total_articles || 0} 条
                              </span>
                            )}
                            {s.last_status === 'error' && (
                              <span
                                className="inline-flex items-center gap-0.5 text-[11px] text-rose-500"
                                title={s.last_error}
                              >
                                <AlertCircle className="h-3 w-3" />
                                {s.last_error || '抓取失败'}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-400">
                            {s.description || s.url}
                            {s.last_fetched_at > 0 && ` · 上次同步 ${formatRelativeTime(s.last_fetched_at)}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {Boolean(s.is_custom) && (
                            <button
                              onClick={() => handleDeleteSource(s.id)}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-950/50"
                              title="删除自定义信源"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <input
                            type="checkbox"
                            checked={Boolean(s.enabled)}
                            onChange={() => handleToggleSource(s)}
                            className="h-4 w-4 cursor-pointer accent-sky-500"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'llm' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <div>
                  <div className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    启用大模型 AI 晨报 & 单篇精读
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    完全可选。不开启也能正常抓取全球 AI 资讯与免费翻译；开启后可一键生成每日晨报和 3 要点精读。
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={form.llm_enabled === 'true'}
                  onChange={(e) =>
                    setForm({ ...form, llm_enabled: e.target.checked ? 'true' : 'false' })
                  }
                  className="h-4 w-4 accent-sky-500"
                />
              </div>

              {/* Presets */}
              <div>
                <div className="mb-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  快速填充常用模型服务商：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LLM_PRESETS.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          llm_enabled: 'true',
                          llm_provider_format: p.format || 'auto',
                          llm_base_url: p.baseUrl,
                          llm_model: p.model,
                        })
                      }
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 transition hover:border-sky-400 hover:text-sky-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    接口协议格式
                  </label>
                  <select
                    value={form.llm_provider_format || 'auto'}
                    onChange={(e) => setForm({ ...form, llm_provider_format: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    <option value="auto">自动识别（anthropic.com 自动走 Claude 原生协议）</option>
                    <option value="anthropic">Anthropic 原生协议（/v1/messages · x-api-key）</option>
                    <option value="openai">OpenAI 兼容协议（/chat/completions · Bearer）</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    API Base URL
                  </label>
                  <input
                    type="text"
                    value={form.llm_base_url || ''}
                    onChange={(e) => setForm({ ...form, llm_base_url: e.target.value })}
                    placeholder="https://api.anthropic.com/v1 或 https://api.deepseek.com/v1"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    API Key（仅保存在本地 SQLite，不上传任何第三方）
                  </label>
                  <input
                    type="password"
                    value={form.llm_api_key || ''}
                    onChange={(e) => setForm({ ...form, llm_api_key: e.target.value })}
                    placeholder="sk-..."
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    模型名称
                  </label>
                  <input
                    type="text"
                    value={form.llm_model || ''}
                    onChange={(e) => setForm({ ...form, llm_model: e.target.value })}
                    placeholder="deepseek-chat / gpt-4o-mini / gemini-2.5-flash"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTestLlm}
                  disabled={testingLlm}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {testingLlm && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  测试大模型连接
                </button>
                {llmTestResult && (
                  <span
                    className={`text-xs ${
                      llmTestResult.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                    }`}
                  >
                    {llmTestResult.text}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="text-xs text-emerald-600 dark:text-emerald-400">{saveMsg}</div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              关闭
            </button>
            {tab !== 'sources' && (
              <button
                onClick={handleSave}
                disabled={saving}
                className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-sky-500 disabled:opacity-50"
              >
                {saving ? '保存中…' : '保存设置'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
