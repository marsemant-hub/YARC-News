# YARC News — 全球 AI 实时情报雷达

一个本地运行、零配置开箱即用、支持后台定时自动更新的全球 AI 资讯聚合平台。

## 核心特性

- **23+ 全球高信号 AI 信源**：覆盖一线实验室（OpenAI、Google DeepMind、Google AI、Anthropic、Hugging Face、NVIDIA）、全球科技媒体（TechCrunch、The Verge、MIT Tech Review、VentureBeat、Ars Technica）、开发者与开源社区（Hacker News AI、smol.ai、Simon Willison、Latent Space、r/LocalLLaMA）、前沿论文（Hugging Face Daily Papers、Ahead of AI、Import AI、arXiv cs.AI）及中文精选（机器之心、量子位、极客公园），并支持自定义添加 RSS/Atom 源。
- **后台自动更新 + 实时推送**：内置后台调度器（默认每 20 分钟自动同步一次，可调），打开页面立即展示最新资讯，同步进度通过 SSE 实时更新。
- **零配置免费中文翻译**：后台自动将英文标题与摘要翻译为中文并本地缓存，支持「中英双语 / 仅中文 / 仅原文」一键切换，无需任何 API Key。
- **自动系统代理适配**：自动识别 Windows 系统代理（Clash / v2ray 等），也支持在网页设置中手动指定代理或直连，并附带连通性测试。
- **可选大模型深度能力**：在设置中填入 DeepSeek / OpenAI / Gemini / 硅基流动 / 本地 Ollama 等 API Key，即可解锁「今日全球 AI 晨报」与单篇「AI 3 要点精读」。
- **Windows 开机后台静默自启**：支持注册到 Windows 启动项，无黑框后台常驻更新。

## 快速使用

1. **一键启动并打开网页**：双击根目录下的 `start-yarc-news.bat`，自动在后台启动服务并打开 `http://localhost:3456`。
2. **开启开机自启（推荐）**：双击 `scripts\install-autostart.bat`，以后开机自动在后台静默更新，浏览器收藏 `http://localhost:3456` 随时打开都是最新资讯。
3. **停止后台服务**：双击 `scripts\stop-background.bat`。
4. **取消开机自启**：双击 `scripts\remove-autostart.bat`。

## 命令行开发 / 运行

```bash
npm install
npm run build
npm start
```
