# YARC News 云端 30 分钟自动更新 + 安卓 APK 部署指南

只需 4 个简单步骤，电脑关机后手机照样每 30 分钟看到最新全球 AI 简报、大模型排行榜，且支持任意冷门文章站内实时中文阅读与后续接入 `Claude Opus 5.5`！

---

## 第一步：推送到你的 GitHub 公开仓库（开启每 30 分钟免费更新）

1. 在 GitHub 新建一个 **Public（公开）** 仓库（例如命名为 `YARC-News`——公开仓库的 GitHub Actions 永久不限免费分钟数，你的 API Key 会放在加密 Secrets 里不会泄露）。
2. 在本机 `d:\YARC-News` 目录打开终端执行：
   ```powershell
   git init
   git add .
   git commit -m "feat: YARC News AI Briefing + Cloud + Android APK"
   git branch -M main
   git remote add origin https://github.com/<你的GitHub用户名>/YARC-News.git
   git push -u origin main
   ```
3. 打开 GitHub 仓库 → **Settings → Pages** → Build and deployment 的 Source 选择 **GitHub Actions**。
4. 切到仓库顶部的 **Actions** → 点 **Update AI Briefing & Deploy Cloud Web** → 点右上角 **Run workflow** 触发首次部署（约 1 分钟后就会生成你的专属网址：`https://<你的用户名>.github.io/YARC-News/`，以后每 30 分钟自动更新一次！）。

---

## 第二步：部署免费的 Cloudflare Worker（开启冷门文章实时现抓现翻 + 手机调 Claude）

1. 登录免费的 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧 **Workers & Pages** → **Create** → **Create Worker**（命名如 `yarc-news-worker`）→ 点 **Deploy**。
2. 点 **Edit code**，把本项目 [cloudflare-worker/worker.js](file:///d:/YARC-News/cloudflare-worker/worker.js) 的完整代码复制粘贴进去，点右上角 **Deploy**。
3. 复制 Cloudflare 给你的 Worker 地址（形如 `https://yarc-news-worker.你的子域.workers.dev`）。
4. 回到 GitHub 仓库 → **Settings → Secrets and variables → Actions → Variables** → **New repository variable**：
   - Name: `WORKER_URL`
   - Value: 粘贴刚才的 Worker 地址
   （保存后，以后每次云端构建会自动内置这个地址；也可以直接在手机 App 的「设置 → 常规」里随时填写/修改。）

---

## 第三步：云端一键编译下载安卓 `YARC-News.apk`（本机零环境安装）

1. 在你的 GitHub 仓库顶部点 **Actions** → 左侧点 **Build Android APK** → 点右上角 **Run workflow**（`app_url` 留空会自动绑定你的 GitHub Pages 网址，如果有自定义 Cloudflare Pages 网址也可以填进去）。
2. 等待约 1 分钟编译完成后，点进本次运行记录，在底部 **Artifacts** 点击下载 **`YARC-News-Android-APK`**，解压得到 **`YARC-News.apk`**。
3. 发到你的安卓手机点击安装即可！
   - 这是**在线壳 APK**：以后只要你在电脑修改代码推到 GitHub，手机上的 App 打开自动变最新版，**不需要反复重装 APK**！
   - 支持下拉刷新、安卓返回键、深色状态栏，且站内所有简报与中文阅读都在 App 内流畅完成。

---

## 第四步（随时可配）：接入 `Claude Opus 5.5`

已经为你预留了完整的 **Anthropic 原生协议（`/v1/messages`）** 和 **OpenAI 兼容中转协议** 双端口，有两种用法：

1. **云端自动用 Claude Opus 5.5 写每日简报与深度解读（推荐）**：
   - 在 GitHub 仓库 → **Settings → Secrets and variables → Actions → Secrets** 添加：
     - `LLM_API_KEY`：你的 Anthropic API Key（或中转站 Key）
   - 在 **Variables** 可选添加（不填默认就是原生 Anthropic + `claude-opus-5.5`）：
     - `LLM_BASE_URL`：`https://api.anthropic.com/v1`（如用 OpenRouter/中转则填中转地址）
     - `LLM_MODEL`：`claude-opus-5.5`（或你的中转站对应模型 ID）
2. **在手机 App / 本地网页端随时配置**：
   - 点右上角 **设置 → AI 晨报与精读** → 点击预设按钮 **「Anthropic Claude Opus 5.5 (官方原生)」** 或 **「Claude Opus 5.5 (OpenAI 兼容中转)」** → 填入 API Key → 点 **测试大模型连接** → 保存即可！
