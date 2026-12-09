// Curated list of domains known to enforce strict anti-bot CAPTCHAs on proxy/datacenter IPs,
// hard paywalls, or mandatory login walls.
export const BUILTIN_RESTRICTED_DOMAINS = {
  // Strict anti-bot / DataDome / Cloudflare blocks
  'reuters.com': '反爬人机验证',
  'bloomberg.com': '反爬与付费墙',
  'forbes.com': '反爬与限流拦截',
  'seekingalpha.com': '反爬与付费墙',
  'axios.com': '反爬拦截',
  'cnbc.com': '区域/反爬限制',

  // Hard paywalls
  'wsj.com': '强付费墙',
  'ft.com': '强付费墙',
  'nytimes.com': '强付费墙',
  'washingtonpost.com': '强付费墙',
  'economist.com': '强付费墙',
  'barrons.com': '强付费墙',
  'theinformation.com': '强付费墙',
  'businessinsider.com': '强付费墙',
  'insider.com': '强付费墙',
  'telegraph.co.uk': '强付费墙',
  'thetimes.com': '强付费墙',
  'thetimes.co.uk': '强付费墙',
  'theatlantic.com': '强付费墙',
  'newyorker.com': '强付费墙',
  'bloomberglinea.com': '付费墙',

  // Mandatory login walls
  'twitter.com': '需登录 X 查看',
  'x.com': '需登录 X 查看',
  'linkedin.com': '需登录查看',
  'facebook.com': '需登录查看',
  'instagram.com': '需登录查看',
  'threads.net': '需登录查看',
};

export function extractHostname(url) {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function parseCustomBlockedDomains(raw = '') {
  return String(raw)
    .split(/[\n,;]+/)
    .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0])
    .filter(Boolean);
}

export function classifyUrlAccess(url, customBlockedRaw = '') {
  const host = extractHostname(url);
  if (!host) return { status: 'ok', reason: '', host: '' };

  // Check user custom blocked domains first
  const customDomains = parseCustomBlockedDomains(customBlockedRaw);
  for (const domain of customDomains) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return { status: 'restricted', reason: '已手动屏蔽该站点', host };
    }
  }

  // Check built-in restricted domains
  for (const [domain, reason] of Object.entries(BUILTIN_RESTRICTED_DOMAINS)) {
    if (host === domain || host.endsWith(`.${domain}`)) {
      return { status: 'restricted', reason, host };
    }
  }

  return { status: 'ok', reason: '', host };
}

const ANTIBOT_PATTERNS = [
  /access\s+to\s+this\s+page\s+has\s+been\s+denied/i,
  /why\s+did\s+this\s+happen\?/i,
  /verify\s+you\s+are\s+(a\s+)?human/i,
  /are\s+you\s+a\s+robot/i,
  /please\s+enable\s+js\s+and\s+disable\s+any\s+ad\s+blocker/i,
  /just\s+a\s+moment\.{0,3}<\/title>/i,
  /attention\s+required!\s*\|\s*cloudflare/i,
  /captcha-delivery\.com|geo\.captcha-delivery|datadome/i,
  /perimeterx|px-captcha/i,
  /访问暂时受限/,
  /我不是机器人/,
  /检测到您的访问异常/,
  /pardon\s+our\s+interruption/i,
  /unusual\s+traffic\s+from\s+your\s+computer/i,
];

const PAYWALL_PATTERNS = [
  /subscribe\s+to\s+continue\s+reading/i,
  /this\s+article\s+is\s+for\s+subscribers\s+only/i,
  /already\s+a\s+subscriber\?\s*sign\s+in/i,
  /you\s+have\s+reached\s+your\s+(monthly\s+)?article\s+limit/i,
];

export function detectRestrictedResponse(statusCode, html = '') {
  if (statusCode === 401 || statusCode === 403 || statusCode === 429 || statusCode === 451) {
    return { restricted: true, reason: `目标站点拒绝访问 (HTTP ${statusCode})` };
  }

  const sample = String(html || '').slice(0, 25_000);
  if (ANTIBOT_PATTERNS.some((re) => re.test(sample))) {
    return { restricted: true, reason: '目标站点触发反爬人机验证' };
  }

  // Only flag paywall when the page also has very little readable text
  if (sample.length < 40_000 && PAYWALL_PATTERNS.some((re) => re.test(sample))) {
    return { restricted: true, reason: '目标站点需要付费订阅' };
  }

  return { restricted: false, reason: '' };
}
