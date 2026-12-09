export const TOPIC_META = [
  { id: 'release', label: '模型发布', icon: 'rocket' },
  { id: 'agent', label: 'Agent & 编程', icon: 'bot' },
  { id: 'llm', label: '大模型核心', icon: 'brain' },
  { id: 'multimodal', label: '多模态视听', icon: 'film' },
  { id: 'opensource', label: '开源工具', icon: 'wrench' },
  { id: 'business', label: '商业与算力', icon: 'coins' },
  { id: 'paper', label: '硬核论文', icon: 'file-text' },
];

const TOPIC_RULES = {
  release:
    /\b(launch|launches|launched|release|releases|released|announc|introduc|unveil|rolling out|now available|new model|gpt-?5|gpt-?4\.5|claude\s*[345]|gemini\s*[234]|deepseek-?[rv]\d|qwen\s*[234]|llama\s*[345]|grok\s*[234]|mistral\s*\d|o[134]-?mini|o[134]-?pro)\b|发布|上线|正式推出|重磅推出|新模型|开源新/i,
  agent:
    /\b(agent|agents|agentic|mcp|model context protocol|cursor|claude code|codex|copilot|windsurf|devin|swe-?bench|vibe coding|coding assistant|tool use|computer use|autonomous|workflow|langgraph|crewai|autogen|openclaw|manus)\b|智能体|编程|代码助手|自动化工作流|工具调用/i,
  llm:
    /\b(llm|llms|large language model|reasoning|chain[- ]of[- ]thought|benchmark|context window|token|fine-?tun|rlhf|post-?training|pre-?training|distillation|inference|quantiz|transformer|moe|mixture of experts|hallucination|alignment|prompt)\b|大模型|推理|上下文|微调|基准测试|对齐|蒸馏/i,
  multimodal:
    /\b(video|image|audio|voice|speech|tts|stt|transcri|sora|veo|runway|kling|midjourney|flux|diffusion|vision|vlm|multimodal|3d|world model|avatar|music|lip-?sync|ocr)\b|视频生成|图像生成|语音|多模态|视觉|世界模型|转录|文生图|文生视频/i,
  opensource:
    /\b(open[- ]source|open[- ]weight|github|hugging\s*face|apache\s*2|mit license|ollama|vllm|llama\.cpp|gguf|mlx|comfyui|self-?host|local\s+llm|local\s+model|repo|library|sdk|cli)\b|开源|本地部署|权重|量化/i,
  business:
    /\b(funding|raised|billion|million|valuation|ipo|acquir|acquisition|merger|nvidia|gpu|chip|tpu|asic|datacenter|data center|compute|capex|revenue|arr|pricing|api price|regulation|lawsuit|antitrust|policy|tariff|export control|pentagon|nsa|ceo|cfo)\b|融资|估值|收购|芯片|算力|数据中心|财报|营收|定价|监管|诉讼|商业化/i,
  paper:
    /\b(arxiv|paper|preprint|researchers|study finds|technical report|whitepaper|ablation|sota|state-of-the-art|theorem|dataset|neurips|icml|iclr|cvpr|acl)\b|论文|研究报告|预印本|技术报告|数据集/i,
};

const ENTITY_RULES = [
  { name: 'OpenAI', regex: /\b(openai|chatgpt|gpt-?[345]|sora|o[134]-?(mini|pro)|sam altman|codex)\b/i },
  { name: 'Anthropic', regex: /\b(anthropic|claude|sonnet|opus|haiku|dario amodei)\b/i },
  { name: 'Google', regex: /\b(google|deepmind|gemini|veo|gemma|alphafold|notebooklm|tpu)\b|谷歌/i },
  { name: 'DeepSeek', regex: /\bdeepseek\b|深度求索/i },
  { name: 'Qwen', regex: /\b(qwen|alibaba cloud|tongyi)\b|通义千问|千问|阿里/i },
  { name: 'Meta', regex: /\b(meta\s+ai|llama\s*[2345]|fair\b|yann lecun|zuckerberg)\b/i },
  { name: 'NVIDIA', regex: /\b(nvidia|cuda|blackwell|rubin|hopper|jensen huang|tensorrt|nim)\b|英伟达/i },
  { name: 'xAI', regex: /\b(xai|grok)\b/i },
  { name: 'Microsoft', regex: /\b(microsoft|copilot|azure ai|phi-?[34])\b|微软/i },
  { name: 'HuggingFace', regex: /\b(hugging\s*face|transformers|diffusers|smolagents)\b/i },
  { name: 'Mistral', regex: /\b(mistral|mixtral|pixtral|devstral|codestral)\b/i },
  { name: 'Apple', regex: /\b(apple intelligence|mlx|coreml|siri)\b|苹果/i },
  { name: 'ByteDance', regex: /\b(bytedance|doubao|seedance|trae)\b|字节|豆包/i },
  { name: 'Cohere', regex: /\bcohere\b/i },
  { name: 'Cursor', regex: /\bcursor\b/i },
  { name: 'Perplexity', regex: /\bperplexity\b/i },
  { name: 'Zhipu/GLM', regex: /\b(zhipu|chatglm|glm-?[45])\b|智谱/i },
  { name: 'Kimi/Moonshot', regex: /\b(moonshot|kimi)\b|月之暗面/i },
  { name: 'MiniMax', regex: /\bminimax\b|海螺/i },
];

const STRONG_AI_TERMS =
  /\b(ai|artificial intelligence|llm|llms|gpt|chatgpt|claude|gemini|openai|anthropic|deepmind|deepseek|qwen|llama|mistral|grok|cohere|perplexity|hugging\s*face|machine learning|deep learning|neural network|transformer|diffusion|agentic|ai agent|mcp|cursor|copilot|codex|sora|veo|midjourney|vllm|ollama|rag|rlhf|fine-?tun|multimodal|reasoning model|foundation model|generative ai|genai|agi|asi|robotics|humanoid|nvidia|gpu cluster|tpu|inference|token|benchmark|arxiv)\b|人工智能|大模型|智能体|具身智能|算力|多模态|深度求索|通义千问|智谱|月之暗面|豆包/i;

const PURE_AI_SOURCES = new Set([
  'openai-news',
  'deepmind-blog',
  'google-ai-blog',
  'huggingface-blog',
  'anthropic-news',
  'hf-daily-papers',
  'ahead-of-ai',
  'import-ai',
  'arxiv-cs-ai',
  'smol-ai-news',
  'latent-space',
  'reddit-localllama',
  'jiqizhixin',
  'qbitai',
]);

export function analyzeArticle(article) {
  const title = article.title || '';
  const titleZh = article.titleZh || article.title_zh || '';
  const summary = article.summary || '';
  const sourceId = article.sourceId || article.source_id || '';
  const category = article.category || '';
  const combined = `${title} ${titleZh} ${summary}`;
  const titleCombined = `${title} ${titleZh}`;

  // 1. Entities
  const entities = [];
  for (const rule of ENTITY_RULES) {
    if (rule.regex.test(combined)) {
      entities.push(rule.name);
    }
  }

  // 2. Topics
  const topics = [];
  for (const [topicId, regex] of Object.entries(TOPIC_RULES)) {
    if (regex.test(combined)) {
      topics.push(topicId);
    }
  }
  if (category === 'papers' && !topics.includes('paper')) {
    topics.push('paper');
  }
  if ((sourceId === 'huggingface-blog' || sourceId === 'reddit-localllama') && !topics.includes('opensource')) {
    topics.push('opensource');
  }

  // 3. AI Relevance & Noise screening
  let aiRelevance = PURE_AI_SOURCES.has(sourceId) ? 90 : 40;
  const titleHasStrongAi = STRONG_AI_TERMS.test(titleCombined);
  const bodyHasStrongAi = STRONG_AI_TERMS.test(combined);

  if (titleHasStrongAi) aiRelevance = Math.max(aiRelevance, 92);
  else if (bodyHasStrongAi) aiRelevance = Math.max(aiRelevance, 70);
  else if (entities.length > 0 && !entities.every((e) => ['Apple', 'Google', 'Microsoft', 'Meta'].includes(e))) {
    aiRelevance = Math.max(aiRelevance, 82);
  } else if (!PURE_AI_SOURCES.has(sourceId)) {
    aiRelevance = 18;
  }

  // Non-AI noise flag for general tech / mixed feeds
  const isNoise = !PURE_AI_SOURCES.has(sourceId) && aiRelevance < 55 ? 1 : 0;

  // 4. Signal Tier (S / A / B)
  const score = Number(article.score || 0);
  const commentsCount = Number(article.commentsCount ?? article.comments_count ?? 0);
  let signalScore = 0;

  if (['openai-news', 'deepmind-blog', 'anthropic-news'].includes(sourceId)) signalScore += 45;
  else if (['huggingface-blog', 'google-ai-blog', 'hf-daily-papers', 'smol-ai-news', 'simon-willison', 'latent-space', 'ahead-of-ai', 'import-ai'].includes(sourceId)) signalScore += 32;
  else if (['hacker-news-ai', 'techcrunch-ai', 'the-verge-ai', 'mit-tech-review-ai', 'jiqizhixin', 'qbitai'].includes(sourceId)) signalScore += 22;
  else signalScore += 14;

  if (topics.includes('release') && titleHasStrongAi) signalScore += 22;
  if (topics.includes('agent') || topics.includes('opensource')) signalScore += 8;
  if (entities.some((e) => ['OpenAI', 'Anthropic', 'Google', 'DeepSeek', 'Qwen', 'Meta', 'NVIDIA', 'xAI'].includes(e))) {
    signalScore += 12;
  }

  if (sourceId === 'hf-daily-papers') {
    if (score >= 45) signalScore += 35;
    else if (score >= 18) signalScore += 20;
  } else {
    if (score >= 180 || commentsCount >= 120) signalScore += 38;
    else if (score >= 70 || commentsCount >= 40) signalScore += 22;
    else if (score >= 25) signalScore += 10;
  }

  let signalTier = 'B';
  if (isNoise) {
    signalTier = 'B';
  } else if (signalScore >= 68) {
    signalTier = 'S';
  } else if (signalScore >= 42) {
    signalTier = 'A';
  }

  return {
    topics: topics.slice(0, 4),
    entities: entities.slice(0, 4),
    aiRelevance,
    isNoise,
    signalTier,
  };
}

// === Techmeme-style Event Clustering ===
const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'as',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'it', 'its', 'that', 'this', 'these', 'those',
  'about', 'into', 'over', 'after', 'before', 'new', 'ai', 'model', 'models', 'now', 'how', 'why',
  'what', 'when', 'who', 'your', 'our', 'their', 'has', 'have', 'had', 'will', 'can', 'just', 'more',
  'out', 'up', 'not', 'but', 'all', 'you', 'they', 'we', 'says', 'said', 'launches', 'launch', 'releases',
]);

function tokenizeForCluster(article) {
  const tokens = new Set();
  const en = (article.title || '').toLowerCase();
  const words = en.match(/[a-z0-9][a-z0-9.+-]{1,}/g) || [];
  for (const w of words) {
    if (!STOP_WORDS.has(w) && w.length >= 2) {
      tokens.add(w);
    }
  }
  // Add Chinese 2-char bigrams from titleZh for cross-language matching
  const zh = (article.titleZh || '').replace(/[^\u4e00-\u9fff]/g, '');
  for (let i = 0; i < zh.length - 1; i++) {
    tokens.add(zh.slice(i, i + 2));
  }
  return tokens;
}

function similarityBetween(aTokens, bTokens, aEntities, bEntities) {
  if (!aTokens.size || !bTokens.size) return 0;
  let shared = 0;
  for (const t of aTokens) {
    if (bTokens.has(t)) shared++;
  }
  const minSize = Math.min(aTokens.size, bTokens.size);
  const overlap = shared / Math.max(1, minSize);

  const sharedEntities = aEntities.filter((e) => bEntities.includes(e)).length;
  // Require meaningful token overlap, boosted if sharing same primary AI company/model
  if (sharedEntities > 0 && overlap >= 0.34 && shared >= 3) return overlap + 0.18;
  if (overlap >= 0.46 && shared >= 4) return overlap;
  return 0;
}

function primaryRankScore(a) {
  const tierVal = a.signalTier === 'S' ? 100 : a.signalTier === 'A' ? 60 : 20;
  const labBoost = a.category === 'labs' ? 35 : 0;
  const zhBoost = a.titleZh ? 10 : 0;
  return tierVal + labBoost + zhBoost + (a.hotScore || 0) * 0.5 + Math.min(40, (a.score || 0) * 0.15);
}

export function clusterArticles(articles) {
  if (!articles || articles.length <= 1) {
    return (articles || []).map((a) => ({ ...a, related: [] }));
  }

  const enriched = articles.map((a) => ({
    article: a,
    tokens: tokenizeForCluster(a),
    entities: a.entities || [],
  }));

  const clusters = [];

  for (const item of enriched) {
    let bestCluster = null;
    let bestSim = 0;

    for (const cluster of clusters) {
      // Only cluster articles within 48 hours of each other
      const timeDiff = Math.abs(item.article.publishedAt - cluster.anchor.article.publishedAt);
      if (timeDiff > 48 * 3_600_000) continue;

      // Avoid merging two different papers from the same arXiv feed unless nearly identical
      if (
        item.article.sourceId === cluster.anchor.article.sourceId &&
        item.article.category === 'papers'
      ) {
        continue;
      }

      const sim = similarityBetween(
        item.tokens,
        cluster.anchor.tokens,
        item.entities,
        cluster.anchor.entities
      );
      if (sim > bestSim) {
        bestSim = sim;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.members.push(item);
    } else {
      clusters.push({ anchor: item, members: [item] });
    }
  }

  return clusters.map((cluster) => {
    if (cluster.members.length === 1) {
      return { ...cluster.members[0].article, related: [] };
    }

    // Elect best primary article
    const sorted = [...cluster.members].sort(
      (x, y) => primaryRankScore(y.article) - primaryRankScore(x.article)
    );
    const primary = { ...sorted[0].article };
    const related = sorted.slice(1, 6).map((m) => ({
      id: m.article.id,
      title: m.article.title,
      titleZh: m.article.titleZh,
      sourceName: m.article.sourceName,
      category: m.article.category,
      lang: m.article.lang,
      url: m.article.url,
      discussionUrl: m.article.discussionUrl,
      domain: m.article.domain,
      publishedAt: m.article.publishedAt,
      score: m.article.score,
      commentsCount: m.article.commentsCount,
      accessStatus: m.article.accessStatus,
      accessReason: m.article.accessReason,
      summary: m.article.summary,
      summaryZh: m.article.summaryZh,
      aiSummary: m.article.aiSummary,
      isRead: m.article.isRead,
      isBookmarked: m.article.isBookmarked,
    }));

    // Multi-source convergence boosts signal tier!
    const distinctSources = new Set(cluster.members.map((m) => m.article.sourceId)).size;
    if (distinctSources >= 3) {
      primary.signalTier = 'S';
    } else if (distinctSources >= 2 && primary.signalTier === 'B') {
      primary.signalTier = 'A';
    }

    // Merge unique entities & topics from related coverage
    primary.entities = Array.from(
      new Set(cluster.members.flatMap((m) => m.article.entities || []))
    ).slice(0, 4);
    primary.topics = Array.from(
      new Set(cluster.members.flatMap((m) => m.article.topics || []))
    ).slice(0, 4);

    // Keep latest timestamp across the cluster so fresh follow-ups stay fresh
    primary.latestClusterAt = Math.max(...cluster.members.map((m) => m.article.publishedAt));
    primary.related = related;
    return primary;
  });
}
