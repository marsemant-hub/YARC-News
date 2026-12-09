// AI-domain terminology protection & post-translation polishing
// Prevents machine translators from turning "LLM" into "法学硕士", "Claude" into "克劳德",
// "Jensen Huang" into "詹森·黄", "tokens" into "代币", "Import AI" into "导入AI", etc.

const PRE_REPLACE_ENGLISH = [
  // Famous AI figures -> canonical Chinese / original names
  [/\bJensen Huang\b/gi, '黄仁勋'],
  [/\bSam Altman\b/gi, 'Sam Altman'],
  [/\bDario Amodei\b/gi, 'Dario Amodei'],
  [/\bDemis Hassabis\b/gi, 'Demis Hassabis'],
  [/\bIlya Sutskever\b/gi, 'Ilya Sutskever'],
  [/\bYann LeCun\b/gi, 'Yann LeCun'],
  [/\bAndrej Karpathy\b/gi, 'Andrej Karpathy'],
  [/\bFei-Fei Li\b/gi, '李飞飞'],
  [/\bAndrew Ng\b/gi, '吴恩达'],
  [/\bDonald Knuth\b/gi, '高德纳 (Donald Knuth)'],
  [/\bGeoffrey Hinton\b/gi, 'Hinton'],

  // Unambiguous AI terms that machine translators notoriously butcher
  [/\bLLMs\b/g, '大模型'],
  [/\bLLM\b/g, '大模型'],
  [/\bSLMs\b/g, '小参数模型'],
  [/\bVLMs\b/g, '视觉语言模型'],
  [/\bVLM\b/g, '视觉语言模型'],
  [/\bopen[- ]weights?\b/gi, '开源权重'],
  [/\bopen[- ]source\b/gi, '开源'],
  [/\bAI agents?\b/gi, 'AI Agent'],
  [/\bagentic\b/gi, 'Agent 化'],
  [/\bcoding models?\b/gi, '编程模型'],
  [/\bcoding assistants?\b/gi, 'AI 编程助手'],
  [/\bvibe coding\b/gi, 'Vibe Coding'],
  [/\bcontext window\b/gi, '上下文窗口'],
  [/\bfine[- ]tuning\b/gi, '微调'],
  [/\bfine[- ]tuned\b/gi, '微调后的'],
  [/\bpost[- ]training\b/gi, '后训练'],
  [/\bpre[- ]training\b/gi, '预训练'],
  [/\breasoning models?\b/gi, '推理模型'],
  [/\bworld models?\b/gi, '世界模型'],
  [/\bweights\b/gi, '模型权重'],
  [/\btokens\b/gi, 'Token'],
  [/\bprompt engineering\b/gi, '提示词工程'],
  [/\bprompts\b/gi, '提示词'],
  [/\bhallucinations?\b/gi, '模型幻觉'],
  [/\bbenchmarks?\b/gi, '基准评测'],
  [/\bdata centers?\b/gi, '数据中心'],
  [/\bImport AI\b/g, 'Import AI'],
  [/\bHugging Face\b/gi, 'Hugging Face'],
];

// Terms that should NEVER be transliterated into weird Chinese names
const PROTECTED_PROPER_NOUNS = [
  'Import AI',
  'Ahead of AI',
  'Latent Space',
  'Hugging Face',
  'Claude Code',
  'Claude',
  'ChatGPT',
  'OpenAI',
  'Anthropic',
  'DeepMind',
  'Gemini',
  'DeepSeek',
  'Mistral',
  'Mixtral',
  'Perplexity',
  'Midjourney',
  'Cursor',
  'Windsurf',
  'Copilot',
  'Codex',
  'Sora',
  'NotebookLM',
  'LessWrong',
  'Hacker News',
  'NeurIPS',
  'ICML',
  'ICLR',
  'arXiv',
  'GitHub',
  'Ollama',
  'vLLM',
  'MCP',
  'RAG',
  'RLHF',
  'CUDA',
  'NVIDIA',
  'Grok',
  'Llama',
  'Qwen',
  'Cohere',
  'SpaceX',
];

const POST_POLISH_CHINESE = [
  // Classic machine-translation blunders in AI news
  [/法学硕士/g, '大模型'],
  [/大语言法学硕士/g, '大语言模型'],
  [/克劳德/g, 'Claude'],
  [/詹森·?黄|延森·?黄|简森·?黄/g, '黄仁勋'],
  [/唐纳德·?克努斯|唐·?克努斯/g, '高德纳 (Donald Knuth)'],
  [/克努斯/g, '高德纳'],
  [/^少错$/gm, 'LessWrong'],
  [/双子座/g, 'Gemini'],
  [/导入\s*AI/g, 'Import AI'],
  [/拥抱脸|抱抱脸/g, 'Hugging Face'],
  [/人工智能代理|AI\s*代理|人工代理/g, 'AI Agent'],
  [/代理工作流|代理式/g, 'Agent 工作流'],
  [/编码模型/g, '编程模型'],
  [/编码助手/g, '编程助手'],
  [/开放重量|开放体重/g, '开源权重'],
  [/模型重量/g, '模型权重'],
  [/变压器模型|变压器架构/g, 'Transformer 架构'],
  [/令牌数|代币数/g, 'Token 数'],
  [/每秒代币|每秒令牌/g, '每秒 Token'],
  [/百万代币|百万令牌/g, '百万 Token'],
  [/上下文窗户/g, '上下文窗口'],
  [/精细调整/g, '微调'],
  [/提示工程/g, '提示词工程'],
  [/双子座\s*([0-9])/g, 'Gemini $1'],
  [/羊驼\s*([0-9])/g, 'Llama $1'],
  [/深度寻找|深寻/g, 'DeepSeek'],
  [/无头\s*Blender/g, '无界面 Blender'],
  [/英伟达\s*\(NVIDIA\)/g, 'NVIDIA'],
  [/\s{2,}/g, ' '],
  // Tidy Chinese punctuation spacing
  [/([\u4e00-\u9fff])\s+([，。！？；：、）】》])/g, '$1$2'],
  [/([（【《])\s+([\u4e00-\u9fff])/g, '$1$2'],
];

export function preprocessForMt(text) {
  if (!text) return { text: '', placeholders: [] };
  let out = String(text);

  for (const [regex, replacement] of PRE_REPLACE_ENGLISH) {
    out = out.replace(regex, replacement);
  }

  // Protect proper nouns with neutral ASCII tokens that MT preserves intact
  const placeholders = [];
  for (const term of PROTECTED_PROPER_NOUNS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'g');
    if (re.test(out)) {
      const token = `ZXQ${placeholders.length}X`;
      placeholders.push({ token, term });
      out = out.replace(re, token);
    }
  }

  return { text: out, placeholders };
}

export function postprocessChinese(text, placeholders = []) {
  if (!text) return '';
  let out = String(text);

  // Restore protected terms (handle case/spacing changes MT might introduce)
  for (const { token, term } of placeholders) {
    const re = new RegExp(`\\s*${token}\\s*`, 'gi');
    out = out.replace(re, ` ${term} `);
  }

  for (const [regex, replacement] of POST_POLISH_CHINESE) {
    out = out.replace(regex, replacement);
  }

  return out
    .replace(/([（【《“])\s+/g, '$1')
    .replace(/\s+([）】》”，。！？；：、])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function polishExistingChinese(text) {
  return postprocessChinese(text, []);
}
