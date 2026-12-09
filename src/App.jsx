import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  Search,
  Settings,
  Sun,
  Moon,
  X,
  Sparkles,
  Newspaper,
  Trophy,
  BookOpen,
  Radio,
} from 'lucide-react';
import BriefingView from './components/BriefingView.jsx';
import TopThreeHeadlines from './components/TopThreeHeadlines.jsx';
import NewsRow from './components/NewsRow.jsx';
import MinimalRail from './components/MinimalRail.jsx';
import LeaderboardView from './components/LeaderboardView.jsx';
import OpenSourcePapersView from './components/OpenSourcePapersView.jsx';
import ArticleReaderModal from './components/ArticleReaderModal.jsx';
import RepoReaderModal from './components/RepoReaderModal.jsx';
import InAppBrowserModal from './components/InAppBrowserModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { apiFetch, formatClockTime, formatCountdown, isApkMode, isCloudMode } from './utils.js';

const TOP_NAV = [
  { id: 'briefing', label: '今日简报' },
  { id: 'news', label: '全部快讯' },
  { id: 'leaderboard', label: '大模型排行' },
  { id: 'opensource', label: '开源与论文' },
  { id: 'bookmarks', label: '收藏' },
];

const APK_BOTTOM_NAV = [
  { id: 'briefing', label: '今日简报', icon: Newspaper },
  { id: 'news', label: '实时讯息', icon: Radio },
  { id: 'leaderboard', label: '排行榜', icon: Trophy },
  { id: 'opensource', label: '开源论文', icon: BookOpen },
];

const TRACK_TABS = [
  { id: 'all', label: '全部' },
  { id: 'release', label: '模型发布' },
  { id: 'agent', label: 'Agent 编程' },
  { id: 'llm', label: '大模型' },
  { id: 'multimodal', label: '多模态' },
  { id: 'opensource', label: '开源' },
  { id: 'business', label: '商业算力' },
];

export default function App() {
  const pureMode = isApkMode();
  const isRealAndroidApk =
    typeof navigator !== 'undefined' && /YARC-Android-APK/i.test(navigator.userAgent || '');
  const hasNativeInsets =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('native_insets') === '1';
  // Web-side solid status-bar shield guarantees older APK installs also never collide with Android 15 status bar
  const needsWebStatusBarShield = isRealAndroidApk && !hasNativeInsets;
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('yarc-theme');
    if (saved) return saved === 'dark';
    return pureMode ? true : window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  // Default landing page: 今日简报 (Briefing FIRST!)
  const [activeTab, setActiveTab] = useState('briefing'); // 'briefing' | 'news' | 'leaderboard' | 'opensource' | 'bookmarks'
  const [briefingRefreshTick, setBriefingRefreshTick] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialTab, setSettingsInitialTab] = useState('general');
  const [readerArticle, setReaderArticle] = useState(null);
  const [readerRepo, setReaderRepo] = useState(null);
  const [browserTarget, setBrowserTarget] = useState(null);

  // Quiet feed filters
  const [topic, setTopic] = useState('all');
  const [entity, setEntity] = useState('');
  const [sort, setSort] = useState('latest'); // 'latest' | 'hot'
  const [onlyImportant, setOnlyImportant] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  // Data
  const [articles, setArticles] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [stats, setStats] = useState(null);
  const [settings, setSettings] = useState({});
  const [cockpit, setCockpit] = useState(null);

  // Live background sync
  const [syncState, setSyncState] = useState({
    syncInProgress: false,
    currentProgress: null,
    nextSyncAt: 0,
  });
  const [newIncomingCount, setNewIncomingCount] = useState(0);

  // AI Briefing
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState('');

  const pageSize = 35;
  const searchTimerRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('yarc-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Smooth Android hardware Back button handling for Built-in Browser, Reader & Repo drawers
  useEffect(() => {
    const onPopState = () => {
      if (browserTarget) {
        setBrowserTarget(null);
        return;
      }
      if (readerArticle) setReaderArticle(null);
      if (readerRepo) setReaderRepo(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [browserTarget, readerArticle, readerRepo]);

  const openInAppBrowser = useCallback((url, title = '') => {
    if (!url) return;
    // Inside Android APK: open in the real native WebView overlay (zero iframe blocks & zero page reload on return)
    if (typeof window !== 'undefined' && typeof window.YarcNativeBrowser?.open === 'function') {
      try {
        window.YarcNativeBrowser.open(url, title || '');
        return;
      } catch {
        // fallback to in-app web browser modal
      }
    }
    if (pureMode && window.location.hash !== '#browser') {
      try {
        window.history.pushState({ browser: true }, '', `${window.location.pathname}${window.location.search}#browser`);
      } catch {
        // ignore
      }
    }
    setBrowserTarget({ url, title: title || '' });
  }, [pureMode]);

  const closeInAppBrowser = useCallback(() => {
    setBrowserTarget(null);
    if (pureMode && window.location.hash === '#browser') {
      try {
        window.history.back();
      } catch {
        // ignore
      }
    }
  }, [pureMode]);

  // Global interceptor: ensure ZERO links anywhere in the app jump out to an external browser
  useEffect(() => {
    const handleGlobalLinkClick = (e) => {
      if (e.defaultPrevented) return;
      const anchor = e.target?.closest?.('a[href]');
      if (!anchor) return;
      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
      let absUrl;
      try {
        absUrl = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (absUrl.protocol !== 'http:' && absUrl.protocol !== 'https:') return;
      const isExternal = absUrl.origin !== window.location.origin;
      if (!isExternal && anchor.target !== '_blank') return;

      e.preventDefault();
      openInAppBrowser(absUrl.toString(), (anchor.textContent || '').trim().slice(0, 60));
    };

    document.addEventListener('click', handleGlobalLinkClick, false);
    return () => document.removeEventListener('click', handleGlobalLinkClick, false);
  }, [openInAppBrowser]);

  const openReader = useCallback((item) => {
    if (pureMode && window.location.hash !== '#reader') {
      try {
        window.history.pushState({ reader: true }, '', `${window.location.pathname}${window.location.search}#reader`);
      } catch {
        // ignore
      }
    }
    setReaderArticle(item);
  }, [pureMode]);

  const closeReader = useCallback(() => {
    setReaderArticle(null);
    if (pureMode && window.location.hash === '#reader') {
      try {
        window.history.back();
      } catch {
        // ignore
      }
    }
  }, [pureMode]);

  const openRepo = useCallback((repo) => {
    if (pureMode && window.location.hash !== '#repo') {
      try {
        window.history.pushState({ repo: true }, '', `${window.location.pathname}${window.location.search}#repo`);
      } catch {
        // ignore
      }
    }
    setReaderRepo(repo);
  }, [pureMode]);

  const closeRepo = useCallback(() => {
    setReaderRepo(null);
    if (pureMode && window.location.hash === '#repo') {
      try {
        window.history.back();
      } catch {
        // ignore
      }
    }
  }, [pureMode]);

  useEffect(() => {
    clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => {
      const q = searchInput.trim();
      setSearch(q);
      if (q && activeTab !== 'news' && activeTab !== 'bookmarks') {
        setActiveTab('news');
      }
    }, 260);
    return () => clearTimeout(searchTimerRef.current);
  }, [searchInput, activeTab]);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await apiFetch('/api/bootstrap');
      setStats(data.stats);
      setSettings(data.settings);
      setSyncState(data.sync);
    } catch {
      // ignore
    }
  }, []);

  const loadCockpit = useCallback(async () => {
    try {
      const data = await apiFetch('/api/cockpit');
      setCockpit(data);
    } catch {
      // ignore
    }
  }, []);

  const loadArticles = useCallback(
    async ({ append = false, currentOffset = 0 } = {}) => {
      if (activeTab !== 'news' && activeTab !== 'bookmarks') return;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        const isBookmarks = activeTab === 'bookmarks';
        const params = new URLSearchParams({
          category: 'all',
          topic: isBookmarks ? 'all' : topic,
          timeRange: isBookmarks || search ? 'all' : '7d',
          sort,
          minSignal: !isBookmarks && onlyImportant ? 'high' : 'all',
          cluster: isBookmarks ? '0' : '1',
          hideNoise: '1',
          limit: String(pageSize),
          offset: String(currentOffset),
        });
        if (!isBookmarks && entity) params.set('entity', entity);
        if (search) params.set('search', search);
        if (isBookmarks) params.set('bookmarked', '1');

        const data = await apiFetch(`/api/articles?${params.toString()}`);
        setTotal(data.total || 0);
        setArticles((prev) => (append ? [...prev, ...(data.items || [])] : data.items || []));
        if (!append) setNewIncomingCount(0);
      } catch {
        // ignore
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [activeTab, topic, entity, sort, onlyImportant, search]
  );

  useEffect(() => {
    loadBootstrap();
    loadCockpit();
  }, [loadBootstrap, loadCockpit]);

  useEffect(() => {
    loadArticles({ append: false, currentOffset: 0 });
  }, [loadArticles]);

  // Live SSE background updates (local Node server only; cloud refreshes on demand / every 30m)
  useEffect(() => {
    if (isCloudMode()) return undefined;
    const es = new EventSource('/api/events');

    es.addEventListener('connected', (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.sync) setSyncState(payload.sync);
        if (payload.stats) setStats(payload.stats);
      } catch {
        // ignore
      }
    });

    es.addEventListener('sync:start', () => {
      setSyncState((prev) => ({ ...prev, syncInProgress: true }));
    });

    es.addEventListener('sync:progress', (e) => {
      try {
        const progress = JSON.parse(e.data);
        setSyncState((prev) => ({ ...prev, syncInProgress: true, currentProgress: progress }));
      } catch {
        // ignore
      }
    });

    es.addEventListener('github:updated', () => loadCockpit());
    es.addEventListener('leaderboard:updated', () => loadCockpit());

    es.addEventListener('sync:done', (e) => {
      try {
        const payload = JSON.parse(e.data);
        setSyncState((prev) => ({
          ...prev,
          syncInProgress: false,
          currentProgress: null,
          lastSyncResult: payload,
        }));
        if (payload.stats) setStats(payload.stats);
        loadCockpit();
        setBriefingRefreshTick((t) => t + 1);
        setArticles((curr) => {
          if (curr.length === 0 || payload.reason === 'manual' || payload.reason === 'startup') {
            loadArticles({ append: false, currentOffset: 0 });
          } else if (payload.totalInserted > 0) {
            setNewIncomingCount((c) => c + payload.totalInserted);
          }
          return curr;
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener('scheduler:updated', (e) => {
      try {
        const payload = JSON.parse(e.data);
        setSyncState((prev) => ({ ...prev, nextSyncAt: payload.nextSyncAt }));
      } catch {
        // ignore
      }
    });

    es.addEventListener('sync:error', () => {
      setSyncState((prev) => ({ ...prev, syncInProgress: false, currentProgress: null }));
    });

    return () => es.close();
  }, [loadArticles, loadCockpit]);

  const handleManualSync = async () => {
    try {
      await apiFetch('/api/sync', { method: 'POST' });
      if (isCloudMode()) {
        await Promise.all([
          loadBootstrap(),
          loadCockpit(),
          loadArticles({ append: false, currentOffset: 0 }),
        ]);
        setBriefingRefreshTick((t) => t + 1);
      }
    } catch {
      // ignore
    }
  };

  const handleToggleBookmark = async (id, isBookmarked) => {
    const res = await apiFetch(`/api/articles/${id}/bookmark`, {
      method: 'POST',
      body: { isBookmarked },
    });
    setArticles((prev) =>
      activeTab === 'bookmarks' && !isBookmarked
        ? prev.filter((a) => a.id !== id)
        : prev.map((a) => (a.id === id ? { ...a, ...res.article } : a))
    );
    setReaderArticle((curr) => (curr && curr.id === id ? { ...curr, ...res.article } : curr));
    if (res.stats) setStats(res.stats);
  };

  const handleToggleRead = async (id, isRead) => {
    const res = await apiFetch(`/api/articles/${id}/read`, {
      method: 'POST',
      body: { isRead },
    });
    setArticles((prev) => prev.map((a) => (a.id === id ? { ...a, ...res.article } : a)));
    if (res.stats) setStats(res.stats);
  };

  const handleAiSummaryArticle = async (id) => {
    const res = await apiFetch(`/api/articles/${id}/ai-summary`, { method: 'POST' });
    setArticles((prev) => prev.map((a) => (a.id === id ? { ...a, ...res.article } : a)));
    setReaderArticle((curr) => (curr && curr.id === id ? { ...curr, ...res.article } : curr));
  };

  const handleGenerateBriefing = async () => {
    setGeneratingBriefing(true);
    setBriefingError('');
    try {
      const res = await apiFetch('/api/briefing/generate', { method: 'POST' });
      setCockpit((prev) => ({ ...(prev || {}), latestBriefing: res.briefing }));
    } catch (err) {
      setBriefingError(err.message);
    } finally {
      setGeneratingBriefing(false);
    }
  };

  const handleBlockDomain = async (domain) => {
    if (!domain) return;
    try {
      const res = await apiFetch('/api/domains/block', {
        method: 'POST',
        body: { domain },
      });
      if (res.settings) setSettings(res.settings);
      if (res.stats) setStats(res.stats);
      loadArticles({ append: false, currentOffset: 0 });
      loadCockpit();
    } catch {
      // ignore
    }
  };

  const openSettings = (tab = 'general') => {
    setSettingsInitialTab(tab);
    setSettingsOpen(true);
  };

  const openMode = settings.open_mode || 'reader';
  const showEnSubtitle = settings.display_lang === 'bilingual';
  const llmEnabled =
    settings.llm_enabled === 'true' &&
    Boolean(
      settings.llm_api_key_set ||
        (settings.llm_base_url || '').includes('127.0.0.1') ||
        (settings.llm_base_url || '').includes('localhost')
    );

  // Dedupe top 3 headlines out of the stream on default desktop news overview
  const showTopThree = !pureMode && activeTab === 'news' && topic === 'all' && !entity && !search && !onlyImportant;
  const topThreeIds = new Set(showTopThree ? (cockpit?.headlines || []).slice(0, 3).map((h) => h.id) : []);
  const streamArticles = showTopThree
    ? articles.filter((a) => !topThreeIds.has(a.id))
    : articles;

  const syncTooltip = syncState.syncInProgress
    ? '后台正在更新全球信源…'
    : `上次更新 ${formatClockTime(stats?.sources?.lastSyncAt)} · ${formatCountdown(syncState.nextSyncAt) || '后台自动更新中'}`;

  return (
    <div className={`min-h-screen bg-[#fafbfc] text-slate-900 dark:bg-[#0b0f17] dark:text-slate-100 ${pureMode ? 'pb-16' : ''}`}>
      {/* Solid Status-Bar Safe Shield for Android APKs without native insets */}
      {needsWebStatusBarShield && (
        <div
          aria-hidden="true"
          className="fixed top-0 right-0 left-0 z-40 h-10 bg-[#fafbfc] dark:bg-[#0b0f17]"
        />
      )}

      {/* Header: Completely omitted in APK pure reading mode for maximum screen space */}
      {!pureMode && (
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#fafbfc]/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0b0f17]/90">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-4 px-5">
          {/* Left: Minimal Wordmark + 4 Top-Level Tabs */}
          <div className="flex items-center gap-7">
            <button
              onClick={() => {
                setActiveTab('briefing');
                setTopic('all');
                setEntity('');
                setSearchInput('');
                setSearch('');
              }}
              className="flex items-center gap-2 text-left"
            >
              <span className="h-2 w-2 rounded-full bg-sky-500" />
              <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                YARC News
              </span>
            </button>

            <nav className="hidden items-center gap-1 sm:flex">
              {TOP_NAV.map((item) => {
                const active = activeTab === item.id;
                const badge = item.id === 'bookmarks' && stats?.bookmarkedCount > 0 ? stats.bookmarkedCount : null;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`relative rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition ${
                      active
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{item.label}</span>
                    {badge !== null && (
                      <span className="ml-1 text-[11px] text-slate-400 tabular-nums">{badge}</span>
                    )}
                    {active && (
                      <span className="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-slate-900 dark:bg-sky-400" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Quiet Search + Live Dot/Refresh + Theme + Settings */}
          <div className="flex items-center gap-2">
            <div className="relative w-40 sm:w-56">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜索 AI 资讯…"
                className="w-full rounded-lg bg-slate-200/55 py-1.5 pr-7 pl-8 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:bg-white focus:ring-1 focus:ring-slate-300 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-900 dark:focus:ring-slate-700"
              />
              {searchInput && (
                <button
                  onClick={() => setSearchInput('')}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={handleManualSync}
              disabled={syncState.syncInProgress}
              className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 disabled:opacity-60 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title={syncTooltip}
            >
              <RefreshCw className={`h-4 w-4 ${syncState.syncInProgress ? 'animate-spin text-sky-500' : ''}`} />
              {!syncState.syncInProgress && (
                <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500" />
              )}
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="切换深浅模式"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              onClick={() => openSettings('general')}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              title="设置（信源 / 代理 / 双语 / AI 晨报）"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Nav Row */}
        <div className="flex items-center justify-around border-t border-slate-200/60 px-2 py-1.5 sm:hidden dark:border-slate-800/80">
          {TOP_NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${
                activeTab === item.id
                  ? 'bg-slate-900 text-white dark:bg-sky-500'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>
      )}

      {/* Main Centered Editorial Container */}
      <main
        className={`mx-auto max-w-[1160px] ${
          pureMode
            ? needsWebStatusBarShield
              ? 'px-4 pt-12 pb-4'
              : 'px-4 pt-4 pb-4'
            : 'px-5 py-7'
        }`}
      >
        {/* Quiet New-Articles Pill */}
        {newIncomingCount > 0 && activeTab === 'news' && (
          <div className="mb-6 flex justify-center">
            <button
              onClick={() => loadArticles({ append: false, currentOffset: 0 })}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-slate-700 dark:bg-sky-500 dark:hover:bg-sky-400"
            >
              <Sparkles className="h-3.5 w-3.5" />
              有 {newIncomingCount} 条新资讯到达，点击刷新
            </button>
          </div>
        )}

        {/* TAB 0: 今日简报 (DEFAULT LANDING PAGE!) */}
        {activeTab === 'briefing' && (
          <BriefingView
            openMode={openMode}
            pureMode={pureMode}
            llmEnabled={llmEnabled}
            refreshSignal={briefingRefreshTick}
            onOpenReader={openReader}
            onOpenRepo={openRepo}
            onOpenArticle={(item) => handleToggleRead(item.id, true)}
            onOpenFeed={() => setActiveTab('news')}
            onOpenLeaderboard={() => setActiveTab('leaderboard')}
            onOpenOpenSource={() => setActiveTab('opensource')}
            onOpenLlmSettings={() => openSettings('llm')}
          />
        )}

        {/* TAB 1: 全部快讯 */}
        {activeTab === 'news' && (
          <>
            {showTopThree && (
              <TopThreeHeadlines
                headlines={cockpit?.headlines || []}
                latestBriefing={cockpit?.latestBriefing}
                openMode={openMode}
                showEnSubtitle={showEnSubtitle}
                llmEnabled={llmEnabled}
                generatingBriefing={generatingBriefing}
                briefingError={briefingError}
                onGenerateBriefing={handleGenerateBriefing}
                onOpenLlmSettings={() => openSettings('llm')}
                onOpenReader={(item) => setReaderArticle(item)}
                onOpenArticle={(item) => handleToggleRead(item.id, true)}
              />
            )}

            {/* Quiet Single-Line Track Filter Bar */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3 dark:border-slate-800/80">
              <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
                {TRACK_TABS.map((t) => {
                  const active = topic === t.id;
                  return (
                    <button
                      key={t.id}
                      onClick={() => setTopic(t.id)}
                      className={`shrink-0 text-[13.5px] transition ${
                        active
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'font-normal text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {!pureMode && (
                <div className="flex items-center gap-4 text-xs text-slate-400">
                  {entity && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {entity}
                      <button onClick={() => setEntity('')} className="hover:text-rose-500">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  )}

                  <button
                    onClick={() => setOnlyImportant((v) => !v)}
                    className={`transition ${
                      onlyImportant
                        ? 'font-semibold text-slate-900 dark:text-sky-400'
                        : 'hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    {onlyImportant ? '● 仅重点' : '仅重点'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setSort('latest')}
                      className={`transition ${
                        sort === 'latest'
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      最新
                    </button>
                    <span className="text-slate-300 dark:text-slate-700">/</span>
                    <button
                      onClick={() => setSort('hot')}
                      className={`transition ${
                        sort === 'hot'
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      最热
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Clean Reading Layout: single-column in pure APK mode, 2-column on desktop */}
            <div className={`grid grid-cols-1 gap-10 ${pureMode ? '' : 'lg:grid-cols-12'}`}>
              <div className={`min-w-0 ${pureMode ? '' : 'lg:col-span-8'}`}>
                {loading ? (
                  <div className="space-y-6 py-2">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <div key={n} className="animate-pulse space-y-2.5">
                        <div className="h-4 w-4/5 rounded bg-slate-200/80 dark:bg-slate-800" />
                        <div className="h-3 w-full rounded bg-slate-100 dark:bg-slate-800/60" />
                        <div className="h-2.5 w-1/3 rounded bg-slate-100 dark:bg-slate-800/50" />
                      </div>
                    ))}
                  </div>
                ) : streamArticles.length === 0 ? (
                  <div className="py-16 text-center">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      当前筛选下暂无资讯
                    </p>
                    <button
                      onClick={() => {
                        setTopic('all');
                        setEntity('');
                        setOnlyImportant(false);
                        setSearchInput('');
                        setSearch('');
                      }}
                      className="mt-3 text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
                    >
                      查看全部今日情报
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                      {streamArticles.map((article) => (
                        <NewsRow
                          key={article.id}
                          article={article}
                          openMode={openMode}
                          showEnSubtitle={showEnSubtitle}
                          compact={pureMode}
                          onOpenReader={openReader}
                          onToggleBookmark={handleToggleBookmark}
                          onToggleRead={handleToggleRead}
                          onBlockDomain={handleBlockDomain}
                        />
                      ))}
                    </div>

                    {articles.length < total && (
                      <div className="mt-8 flex justify-center">
                        <button
                          onClick={() =>
                            loadArticles({ append: true, currentOffset: articles.length })
                          }
                          disabled={loadingMore}
                          className="rounded-lg border border-slate-200 bg-white px-5 py-2 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 disabled:opacity-50 dark:border-slate-800 dark:bg-[#111722] dark:text-slate-300 dark:hover:border-slate-700"
                        >
                          {loadingMore ? '加载中…' : '加载更多资讯'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Minimal Quiet Right Rail (desktop only) */}
              {!pureMode && (
                <div className="lg:col-span-4">
                  <div className="lg:sticky lg:top-20">
                    <MinimalRail
                      trendingEntities={cockpit?.trendingEntities || []}
                      leaderboardMini={cockpit?.leaderboardMini || null}
                      activeEntity={entity}
                      onSelectEntity={(ent) => setEntity(ent)}
                      onOpenLeaderboard={() => setActiveTab('leaderboard')}
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 2: 大模型排行 */}
        {activeTab === 'leaderboard' && (
          <LeaderboardView
            pureMode={pureMode}
            onJumpToEntityNews={
              pureMode
                ? undefined
                : (ent) => {
                    setEntity(ent);
                    setTopic('all');
                    setActiveTab('news');
                  }
            }
          />
        )}

        {/* TAB 3: 开源与论文 */}
        {activeTab === 'opensource' && (
          <OpenSourcePapersView
            githubTrending={cockpit?.githubTrending || []}
            openMode={openMode}
            onOpenReader={openReader}
            onOpenRepo={openRepo}
            onOpenArticle={(item) => handleToggleRead(item.id, true)}
          />
        )}

        {/* TAB 4: 收藏 */}
        {activeTab === 'bookmarks' && (
          <div className="mx-auto max-w-3xl">
            <div className="mb-4 border-b border-slate-200/80 pb-3 dark:border-slate-800">
              <h1 className="text-base font-bold text-slate-900 dark:text-white">我的收藏</h1>
            </div>
            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">加载中…</div>
            ) : articles.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-400">
                还没有收藏任何资讯，在新闻列表中悬停点击书签图标即可收藏。
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {articles.map((article) => (
                  <NewsRow
                    key={article.id}
                    article={article}
                    openMode={openMode}
                    showEnSubtitle={showEnSubtitle}
                    onOpenReader={(item) => setReaderArticle(item)}
                    onToggleBookmark={handleToggleBookmark}
                    onToggleRead={handleToggleRead}
                    onBlockDomain={handleBlockDomain}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Clean 3-Tab Bottom Bar in Pure Android APK Reading Mode */}
      {pureMode && (
        <nav className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/80 bg-[#fafbfc]/95 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0b0f17]/95">
          <div className="mx-auto flex h-14 max-w-[760px] items-center justify-around px-2">
            {APK_BOTTOM_NAV.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className={`flex flex-col items-center justify-center gap-0.5 px-4 py-1 text-[11px] font-medium transition ${
                    active
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Slide-over Bilingual / Pure Chinese Reader */}
      <ArticleReaderModal
        article={readerArticle}
        defaultMode={showEnSubtitle ? 'bilingual' : 'zh'}
        pureMode={pureMode}
        safeTop={needsWebStatusBarShield}
        llmEnabled={llmEnabled}
        onClose={closeReader}
        onBlockDomain={handleBlockDomain}
        onToggleBookmark={handleToggleBookmark}
        onAiSummary={handleAiSummaryArticle}
        onOpenLlmSettings={() => {
          setReaderArticle(null);
          openSettings('llm');
        }}
        onArticleUpdated={(updated) => {
          setArticles((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
          setReaderArticle((curr) => (curr && curr.id === updated.id ? { ...curr, ...updated } : curr));
        }}
      />

      {/* In-app GitHub Repo Chinese README Reader */}
      <RepoReaderModal
        repo={readerRepo}
        pureMode={pureMode}
        safeTop={needsWebStatusBarShield}
        onClose={closeRepo}
      />

      {/* Global Built-In Browser Modal (catches all external web links — zero external browser jumps) */}
      <InAppBrowserModal
        url={browserTarget?.url || ''}
        title={browserTarget?.title || ''}
        safeTop={needsWebStatusBarShield}
        onClose={closeInAppBrowser}
      />

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsInitialTab}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSettingsSaved={(updated) => {
          setSettings(updated);
          loadBootstrap();
          loadArticles({ append: false, currentOffset: 0 });
          loadCockpit();
        }}
        onSourcesChanged={() => {
          loadBootstrap();
          loadArticles({ append: false, currentOffset: 0 });
          loadCockpit();
        }}
      />
    </div>
  );
}
