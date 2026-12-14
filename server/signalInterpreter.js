import { getSettings, updateArticleAiSummary } from './db.js';
import { getTranslatedArticleReader } from './reader.js';
import { callLlmChat, hasUsableLlmConfig, isCorruptedLlmOutput } from './llmClient.js';

const SIGNAL_PATTERNS = [
  {
    id: 'lawsuit_policy',
    test: /lawsuit|sue|sued|copyright|regulation|senator|hearing|prohibit|ban|policy|antitrust|pentagon|nsa|cryptography|起诉|诉讼|版权|监管|听证会|参议员|禁止|政策|漏洞|安全/i,
    essence: '监管、版权和安全红线正在收紧，AI 行业不再是随便野蛮生长的阶段了。',
    behind:
      '大模型越往核心业务和敏感领域走，法律、版权和政策约束就越硬。接下来大厂拼的不只是谁的模型更聪明，还得拼谁付得起合规与版权授权的成本；小团队的门槛会越来越高。',
    action:
      '如果你在做 AI 产品或重度依赖某个模型，留意哪些功能或数据以后可能会被限制、涨价；普通人看个大方向就行。',
  },
  {
    id: 'authority_shift',
    test: /knuth|turing|lecture|skeptic|skepticism|programming|near the end|改变|剧变|态度|讲座|高德纳|图灵/i,
    essence: '以前最看不上 AI 的顶尖计算机大牛，现在态度明显松动了。',
    behind:
      '这类硬核大牛平时最挑剔，连他们都开始认真讨论大模型，比厂商自己开发布会更有说服力。说明头部模型已经不只是“写写简单代码、偶尔瞎编”，而是真的开始在硬核算法、数学推理这些高难活上派上用场了。',
    action:
      '是个很实在的风向信号：AI 帮人做复杂思考和写代码的上限又抬高了一截，现在把顶尖模型真正用进日常主力工作，收益最大。',
  },
  {
    id: 'cost_product_launch',
    test: /launch|launches|unveil|introduces|assistant|cost|cheaper|pricing|layoff|slowdown|free and paid|推出|发布|上线|助手|降低.*成本|裁员|免费|付费/i,
    essence: '厂商不怎么光顾着秀参数了，现在都在拼“把成本打下来”和“塞进常用软件里”。',
    behind:
      '大家已经不爱专门切去一个聊天框问 AI 了，软件巨头都在把 AI 直接揉进原有工具里，同时靠更便宜的模型降本，再按免费/付费分层收钱。行业已经进入真刀真枪拼留存和赚钱效率的阶段。',
    action:
      '就看一条标准：它能不能帮你省掉手头的重复活？能立刻上手提效就试试，只是换个壳蹭热度的直接划走。',
  },
  {
    id: 'agent_coding',
    test: /agent|agentic|mcp|codex|cursor|claude code|copilot|terminal|workflow|harness|vulnerability|智能体|编程|代码|终端|工作流/i,
    essence: 'AI 正在从“陪你聊天答疑”，变成“自己动手把整件事干完”。',
    behind:
      '现在最卷的方向就是 Agent（能自己读文件、写代码、调工具、跑测试闭环）。谁能让 AI 更稳、更省钱地替人干完一连串真实任务，谁就能抢下接下来最大的效率红利。',
    action:
      '值得重点留意。如果你平时写代码、做分析或处理大量电脑操作，这类新工具值得抽空亲自试一试。',
  },
  {
    id: 'multimodal_edge',
    test: /image|video|voice|speech|audio|transcription|nano|on-device|edge|physical ai|world model|图像|视频|语音|转录|端侧|物理AI|多模态/i,
    essence: 'AI 正在跳出纯文字聊天框，往图、视频、语音和本地设备里铺开。',
    behind:
      '图像视频开始支持精准分步修改，语音和决策模型也越做越小、能直接跑在本地设备上。好处很明显：响应更快、费用更低、隐私更安全，真正开始进入日常设计、搜索和硬件场景。',
    action:
      '重点看三件事：好不好控制、够不够便宜、能不能本地直接用——这决定了它到底是玩具，还是真能替代旧工具。',
  },
  {
    id: 'opensource_paper',
    test: /open[- ]source|open[- ]weight|github|hugging face|arxiv|paper|neurips|benchmark|sota|开源|论文|权重|基准/i,
    essence: '开源社区和最新论文又在快速追平闭源大厂的领先优势。',
    behind:
      '闭源大厂刚做出来的新能力，往往没过几个月就会被开源社区复现，甚至做得更轻、更好部署。今天在开源圈和论文榜火起来的东西，基本就是未来三到六个月各类商业产品的新功能预告。',
    action:
      '写代码或爱折腾的可以收藏去原项目看看；不做技术的记住它带来的新能力趋势就够了。',
  },
  {
    id: 'compute_funding',
    test: /nvidia|gpu|chip|tpu|datacenter|funding|billion|valuation|merger|acquisition|revenue|芯片|算力|融资|估值|合并|财报|英伟达/i,
    essence: '芯片、算力和大笔资金的流向，正在决定下一轮谁还能留在牌桌上。',
    behind:
      '前沿大模型说到底还是烧钱烧算力的重资产竞争。芯片够不够卖、真金白银的营收涨没涨、大厂还愿不愿意砸钱，比各种口号更能反映行业到底是真火还是虚火。',
    action:
      '当成行业温度计来看就好——多看实际营收、芯片订单和裁员/扩招动向，少信公关稿里的虚高估值。',
  },
];

async function callLlmDeepInterpret(article, reader, settings) {
  const keyPoints = (reader?.signalBrief?.keyPoints || []).map((p, i) => `${i + 1}. ${p}`).join('\n');
  const excerpt = (reader?.blocks || [])
    .slice(0, 12)
    .map((b) => b.textZh || b.text)
    .join('\n')
    .slice(0, 2200);

  const prompt = `请你像一个懂行的中国朋友，花 20 秒用自然大白话告诉我这篇文章背后的真实信号。
严格要求：
- 说人话、多用短句，禁止翻译腔、禁止超长定语、禁止官话套话（不要写“迎来拐点”“正实质性介入”“核心主角”之类的话）。
- 保留常见英文专有名词（Claude、GPT、Gemini、Agent、OpenAI 等）。
- 严格分 3 段输出，总字数 160-240 字：

**一句话看懂**：剥掉铺垫，直说这事到底怎么回事。
**背后的信号**：为什么这事值得看？反映出 AI 圈什么真实变化？
**要不要关心**：直接给结论（值得盯紧 / 顺手试试 / 知道就行）和原因。

文章标题：${article.titleZh || article.title}
来源：${article.sourceName}${article.score > 0 ? `（社区 ${article.score} 赞）` : ''}
情报卡要点：
${keyPoints || article.summaryZh || article.summary}

正文节选：
${excerpt}`;

  return callLlmChat(
    [
      {
        role: 'system',
        content: '你是懂 AI 行业、说话直白干练的中文情报顾问，擅长用自然短句把复杂新闻讲透，绝不说翻译腔和套话。',
      },
      { role: 'user', content: prompt },
    ],
    settings,
    { temperature: 0.35, maxTokens: 4096, reasoningEffort: 'low' }
  );
}

function buildSmartRuleInterpretation(article, reader) {
  const keyPoints = reader?.signalBrief?.keyPoints || [];
  const combinedText = [
    article.title,
    article.titleZh,
    article.summary,
    article.summaryZh,
    ...keyPoints,
  ]
    .filter(Boolean)
    .join(' ');

  const matched =
    SIGNAL_PATTERNS.find((p) => p.test.test(combinedText)) || {
      essence: '这是一条来自全球 AI 一线的最新动态，说明相关产品或技术还在快速迭代。',
      behind:
        '单看一条新闻未必马上改天换地，但放在最近各大厂商密集更新的节奏里，能帮你摸清整个行业往哪边走。',
      action: '花 10 秒看懂大意就行；如果正好和你平时用的工具或关注的领域相关，再往下看原文。',
    };

  const entities = (article.entities || []).slice(0, 2);
  const entityNote = entities.length ? `这条消息直接牵涉到 ${entities.join(' 和 ')}。` : '';

  let heatNote = '';
  if (article.score >= 150) {
    heatNote = ` 这篇在海外开发者社区已经拿到 ${article.score} 个赞，业内讨论热度非常高。`;
  } else if (article.score >= 40) {
    heatNote = ` 目前社区里已有 ${article.score} 人点赞关注。`;
  } else if (article.category === 'labs') {
    heatNote = ` 而且这是 ${article.sourceName} 官方自己放出来的一手消息。`;
  }

  return {
    mode: 'builtin',
    essence: `${entityNote}${matched.essence}`,
    behind: `${matched.behind}${heatNote}`,
    action: matched.action,
  };
}

export async function interpretArticleSignalWithReader(article, reader, { forceLlm = false } = {}) {
  const settings = getSettings();

  if (hasUsableLlmConfig(settings)) {
    if (!forceLlm && article.aiSummary && !isCorruptedLlmOutput(article.aiSummary)) {
      return {
        mode: 'llm',
        text: article.aiSummary,
        model: settings.llm_model,
      };
    }
    try {
      const llmText = await callLlmDeepInterpret(article, reader, settings);
      if (llmText && !isCorruptedLlmOutput(llmText)) {
        updateArticleAiSummary(article.id, llmText);
        return {
          mode: 'llm',
          text: llmText,
          model: settings.llm_model,
        };
      }
    } catch {
      // Fall back gracefully to instant built-in interpretation if LLM fails
    }
  }

  const builtIn = buildSmartRuleInterpretation(article, reader);
  return {
    mode: 'builtin',
    essence: builtIn.essence,
    behind: builtIn.behind,
    action: builtIn.action,
  };
}

export async function interpretArticleSignal(article, { forceLlm = false } = {}) {
  const reader = await getTranslatedArticleReader(article, { forceRefresh: false });
  return interpretArticleSignalWithReader(article, reader, { forceLlm });
}
