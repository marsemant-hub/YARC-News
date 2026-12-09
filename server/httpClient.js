import { execSync } from 'node:child_process';
import { ProxyAgent, fetch as undiciFetch } from 'undici';

let cachedSystemProxy = undefined;
let cachedSystemProxyAt = 0;
const proxyAgentCache = new Map();

export function detectWindowsSystemProxy() {
  const now = Date.now();
  if (cachedSystemProxy !== undefined && now - cachedSystemProxyAt < 60_000) {
    return cachedSystemProxy;
  }

  // 1. Check standard env variables first
  const envProxy =
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    process.env.ALL_PROXY;
  if (envProxy && envProxy.trim()) {
    cachedSystemProxy = normalizeProxyUrl(envProxy.trim());
    cachedSystemProxyAt = now;
    return cachedSystemProxy;
  }

  // 2. On Windows, check Internet Settings registry (Clash/v2ray/system proxy)
  if (process.platform === 'win32') {
    try {
      const output = execSync(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable && reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer',
        { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const enabledMatch = output.match(/ProxyEnable\s+REG_DWORD\s+0x([0-9a-fA-F]+)/);
      const isEnabled = enabledMatch && parseInt(enabledMatch[1], 16) === 1;
      if (isEnabled) {
        const serverMatch = output.match(/ProxyServer\s+REG_SZ\s+(.+)/);
        if (serverMatch && serverMatch[1]) {
          let raw = serverMatch[1].trim();
          // Handle format like "http=127.0.0.1:7890;https=127.0.0.1:7890"
          if (raw.includes('=')) {
            const parts = raw.split(';');
            const httpsPart = parts.find((p) => p.toLowerCase().startsWith('https='));
            const httpPart = parts.find((p) => p.toLowerCase().startsWith('http='));
            raw = (httpsPart || httpPart || parts[0]).split('=').slice(1).join('=');
          }
          cachedSystemProxy = normalizeProxyUrl(raw);
          cachedSystemProxyAt = now;
          return cachedSystemProxy;
        }
      }
    } catch {
      // Ignore registry read errors
    }
  }

  cachedSystemProxy = null;
  cachedSystemProxyAt = now;
  return null;
}

export function normalizeProxyUrl(raw) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^socks/i.test(trimmed)) return null; // undici ProxyAgent handles http/https proxy
  return `http://${trimmed}`;
}

export function resolveProxyUrl(settings = {}) {
  const mode = settings.proxy_mode || 'auto';
  if (mode === 'direct') return null;
  if (mode === 'custom') {
    return normalizeProxyUrl(settings.proxy_url || '');
  }
  return detectWindowsSystemProxy();
}

function getDispatcher(proxyUrl) {
  if (!proxyUrl) return undefined;
  if (!proxyAgentCache.has(proxyUrl)) {
    proxyAgentCache.set(proxyUrl, new ProxyAgent({ uri: proxyUrl }));
  }
  return proxyAgentCache.get(proxyUrl);
}

export async function smartFetch(url, options = {}, settings = {}) {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const proxyUrl = options.forceDirect ? null : resolveProxyUrl(settings);
  const dispatcher = getDispatcher(proxyUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'User-Agent':
      options.userAgent ||
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
    Accept: options.accept || 'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml, */*',
    ...(options.headers || {}),
  };

  try {
    const res = await undiciFetch(url, {
      method: options.method || 'GET',
      headers,
      body: options.body,
      redirect: 'follow',
      signal: controller.signal,
      dispatcher,
    });
    return res;
  } catch (err) {
    // If proxy failed and we were in auto mode, try one direct fallback for domestic sources
    if (proxyUrl && (settings.proxy_mode || 'auto') === 'auto' && !options.noDirectFallback) {
      const directController = new AbortController();
      const directTimer = setTimeout(() => directController.abort(), timeoutMs);
      try {
        return await undiciFetch(url, {
          method: options.method || 'GET',
          headers,
          body: options.body,
          redirect: 'follow',
          signal: directController.signal,
        });
      } finally {
        clearTimeout(directTimer);
      }
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function clearProxyCache() {
  cachedSystemProxy = undefined;
  cachedSystemProxyAt = 0;
}
