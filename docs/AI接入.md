# 接入 AI：三条建议怎么让模型来写

一句话：**模型在 GitHub Actions 里跑，前端只读它写好的静态 JSON。** 页面里没有 key，也没有对模型的一次直接请求。

---

## 一、为什么不直接在前端调模型

| 方案 | 行不行 | 卡在哪 |
|---|---|---|
| 前端直接调模型接口 | ❌ | ① API key 写在前端，DevTools 里一眼就能抄走；② 绝大多数模型接口不开 CORS，浏览器里请求直接失败 |
| 加一个服务器/Serverless 代理 | ✅ 能跑 | 要多维护一个线上服务；`workers.dev`、`vercel.app` 这类域名在国内访问不稳定，考核现场容易翻车 |
| **构建时预生成，前端读静态 JSON** | ✅ **本项目采用** | 每天有定时任务写一次；不是「每次打开实时生成」 |

选第三条还有两个理由：

- 计划书第 83 行本来就是这么写的：「每天固定时间后台跑一次……用户打开页面读的是存好的内容，不用每次等模型现算」。
- 任务书要求本轮「无需完成后端」，定时任务不是后端，它只是构建流程。

---

## 二、数据怎么流动

```
每天 21:00 UTC（北京 05:00）
   GitHub Actions ──> scripts/generate-advice.mjs
                         │  15 次调用：5 种天气 × 3 个阶段
                         │  key 从仓库 Secrets 读，不进代码
                         ▼
                   data/advice-ai.json  ──自动提交──> 仓库 ──> Pages 重新构建
                                                                    │
别人打开首页 ──> js/ai.js 读 data/advice-ai.json ──> 按「天气|阶段」命中三条
                                                                    │
                                      命中：替换文案 + 显示「AI」那行小字
                                      没命中 / 读不到 / 不合格：用 data/advice.js 的模板
```

`data/advice-ai.json` 的键是 `天气|阶段`，一共 15 个：

```
sunny|mass   sunny|bridge   sunny|close
cloudy|…     overcast|…     rain|…
snow|…
```

模型可以在文案里写 `{temp}`、`{wind}`、`{profile}` 三个占位符，前端会用当天真实的温度、风力和档案摘要替换掉——所以同一份稿子，不同的人看到的话不一样。

---

## 三、上线四步（大约 10 分钟）

1. **拿一个 key**。任选一家 OpenAI 兼容接口都可以：
   - DeepSeek：`https://api.deepseek.com`，模型 `deepseek-chat`，便宜
   - 阿里云百炼（通义千问）：`https://dashscope.aliyuncs.com/compatible-mode/v1`，模型 `qwen-plus`，有免费额度
   - 智谱：`https://open.bigmodel.cn/api/paas/v4`，模型 `glm-4-flash`
2. **配 Secrets**：仓库 → Settings → Secrets and variables → Actions → New repository secret
   - `AI_API_KEY`（必填）
   - `AI_BASE`（可选，默认 DeepSeek 的地址）
   - `AI_MODEL`（可选，默认 `deepseek-chat`）
3. **手动跑一次**：仓库 → Actions → 「每天生成三条建议」 → Run workflow
4. **看结果**：跑完 `data/advice-ai.json` 里应该多出 15 条，并且有一条自动提交。之后每天 05:00 自己更新。

**没配 `AI_API_KEY` 也没关系**：脚本会打印一行提示后正常退出，不改动文件；前端读不到内容就一直用模板，功能一点不少。

---

## 四、出了事怎么办（这就是「兜底」要写清的部分）

| 情况 | 表现 | 为什么不会翻车 |
|---|---|---|
| 忘了配 key | 每天的任务跑完什么都不改 | 脚本发现没有 key 就退出 |
| 接口超时 / 限流 | 那一条失败，保留上一次的结果 | 每条单独重试 3 次，失败的键不覆盖 |
| 模型返回的不是 JSON | 这一条判为失败 | `response_format: json_object` + 解析失败即丢 |
| 文案里有「诊断/治疗」或「你应该」 | 这条不合格 | 生成脚本和前端 `js/ai.js` 各校验一次，有一条不合格整组不用 |
| 文件没更新 / 请求失败 | 首页显示模板文案 | `js/ai.js` 出错就返回 `null`，一行都不改 |

---

## 五、成本

一次运行 15 次调用，每次输出三条 60 字左右的中文，大约 300 token 输出 + 200 token 输入。
按 DeepSeek 的价格算，**一天不到 1 分钱**；一个月几毛钱。所以定时任务每天跑完全不用心疼。

---

## 六、答辩被问到就这么说

1. **AI 在哪**：不是前端直接调，是 GitHub Actions 每天用模型把「5 种天气 × 3 个阶段」写一遍，存成 `data/advice-ai.json`，页面读这份文件。→ 打开 Actions 的运行记录给他看。
2. **key 放哪**：仓库 Secrets，代码里没有任何 key。前端根本不发模型请求，所以也不存在被抄走的问题。
3. **模型胡说怎么办**：三道闸——生成时用 JSON 格式约束 + 语气规则，生成后校验长度和禁用词，前端再校验一次；任何一道不过就用模板，页面永远不会空着。
4. **是不是实时个性化**：不是。每天一次、按天气和阶段分档，前端用真实天气和档案摘要填占位符。这是计划书的原方案，也是这个产品该有的频率——早上出门前那五分钟，一天一次就够。

---

## 七、两个别犯的错

- **不要把 key 写进任何 `.html` / `.js`**，包括 `data/advice-ai.json` 的 `note` 里。仓库是公开的。
- **不要用 `.env` 文件**。Actions 里用 Secrets，本地测试用 `AI_API_KEY=xxx node scripts/generate-advice.mjs` 这种临时环境变量。
