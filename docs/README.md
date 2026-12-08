# 今日宜 · 今天适合穿什么、吃什么、做什么

换季容易难受的大学生，早上出门前那五分钟，需要三句具体的话：今天穿什么、吃什么、做什么，以及每句话为什么。

这是 2026 淳阳项目组前端第一轮的作品：只用 HTML、CSS、JavaScript 三件套，六个页面，没有框架、没有后端。

## 怎么打开

- **线上**：<https://guzheyu666.github.io/jinriyi/>（由 GitHub Pages 发布，仓库推上去后自动更新；首次启用和验收步骤见 [部署与重构清单](部署与重构清单.md)）
- **本地**：直接双击 `index.html`（纯静态，不需要起服务器）

## 六个页面

| 页面 | 文件 | 做什么 |
|---|---|---|
| 今日（首页） | `index.html` | 天气卡 + 三条建议 + 一句提醒 |
| 知识卡 | `card.html` | 某条建议的依据、出处、其他可能原因 |
| 打卡 | `checkin.html` | 心情五档 + 身体勾选 + 备注 |
| 我的记录 | `record.html` | 日历（可翻月）、点某天看简报、发现 |
| 个人档案 | `profile.html` | 九道题，决定建议的写法 |
| 设置 | `settings.html` | 城市/区县、提醒、用当前位置 |

## 哪些是真的，哪些是模拟的

这一轮最重要的是把这条说清楚，不然容易被当成「全是假的」。

**真的（接了外网接口）**

- 天气：城市名 → 经纬度 → 当前天气，走 [Open-Meteo](https://open-meteo.com/) 的公开接口。
  不用注册、**没有密钥**，所以前端代码里也没有任何需要藏起来的东西。
- 模型：优先用中国气象局的 GRAPES 模型（和手机上更接近），它某些时段没有数据就自动退回默认模型，页面底部会写明当前用的是哪个。
- 接下来 12 小时的小时预报、接下来 7 天的逐日预报，以及「今天比昨天高/低几度」：和当前天气同一个数据源，
  但放在另一个请求里（中国气象局模型没有逐小时/逐日数据，混在一起会让当前天气整个变成 `null`）。
- 区县下拉：全国 670 个城市、2973 个区县的行政区划表（`data/regions.js`，公开数据，90KB）。
- 打卡记录、档案、设置、换过的建议、用过的位置：存在浏览器 `localStorage` 里，刷新不丢。
- **AI 写的三条建议**：GitHub Actions 每天用模型写好 15 条（5 种天气 × 3 个阶段），
  存成 `data/advice-ai.json` 一起提交；前端只读这个文件，页面里没有 key，也不发模型请求。
  接入方法和兜底策略见 [AI接入](AI接入.md)。

**模拟的**

- **三条建议的模板文案**（`data/advice.js`）：AI 那份没命中时会退回这里，文案是人写的，
  里面 `{temp}` `{wind}` 会替换成真实天气。
- 知识卡的出处（`data/cards.js`）：条目名、机构名、抓取日期是演示用的，**不代表真的查过这些文献**。
- 没有真的打过卡时，`js/mock.js` 里那 9 天记录是假数据；有真实打卡后就不再使用。
- 「发现」：按真实打卡记录做**两组对比**（有该因子的日子 vs 没有的），置信度按样本天数分三档；打卡会存下当天的天气快照，所以「闷湿天是不是更容易头沉」这类对比算得出来。

**上一版这里写「三条建议仍然是模拟数据」——接上 AI 之后这句话不再准确，改成上面这样。**

## 目录结构

```
index.html  card.html  checkin.html  record.html  profile.html  settings.html
css/   base.css（重置 + 颜色变量 + 字号）  layout.css（页头/导航/栅格/动效）  pages.css（各页差异）
js/    render.js（渲染与交互）  nav.js（导航高亮与返回）  weather-api.js（取天气）  ai.js（读 AI 那份建议）  mock.js（假打卡）
data/  weather.js  advice.js  advice-ai.json（Actions 每天生成）  cards.js  regions.js
scripts/  generate-advice.mjs（调模型写建议，只在 Actions 里跑）
.github/workflows/daily-advice.yml（每天 05:00 跑上面那个脚本）
app-android/  安卓工程（AndroidManifest + MainActivity + 图标），出 apk 用
img/   favicon.svg  icon-192.png  icon-512.png  apple-touch-icon.png
manifest.webmanifest（加到主屏幕用的站名/图标/全屏设置）  sw.js（Service Worker，断网退回缓存）
docs/  README.md  screenshots/  学习记录.md  讲解要点.md  代码地图.md  部署与重构清单.md  做成App.md  装到手机.md  安卓APK.md  AI接入.md
```

## 几个设计上的约定

- **数据和页面分开**：换文案只改 `data/` 里的文件，不动页面。
- **从大众到个人是看得见的**：首页建议区上面有一行阶段条，前 6 次打卡用通用说法（不拿档案猜），
  第 7 次起才掺个人记录，20 次以后以你自己的规律为主。阈值和计划书表 3 一致。
- **颜色、字号、间距只在 `base.css` 里定义**，其余文件只用变量，不写死数值。
- **宁可空着也不编**：查不到来源就写「暂时没找到可靠依据」，样本不够就不显示「发现」。
- **不做诊断**：所有文案只写「可能」「倾向」，不写因果。

## 视觉与动效

- **天气图形**：天气卡右上角那朵云/太阳，五套内联 SVG（`render.js` 里的 `SKY_ART`），跟着 `data-sky` 换。
  用 SVG 不用图片，是为了颜色能跟 CSS 变量和深色模式走，而且没有额外请求。
- **IP 形象**：一朵带眼睛的小云，只出现在「还没有内容」的地方——空状态和首次引导弹窗。
- **动效**：页面入场、建议卡依次出场、温度数字从 0 滚上去、骨架屏呼吸、打卡记下后那一句落定。
  全部写在 `layout.css` 的 `@media (prefers-reduced-motion: no-preference)` 里：系统开了「减少动态效果」就直接看最终状态。
- **页面切换**：`base.css` 里的 `@view-transition { navigation: auto; }`，支持的浏览器会自动淡入淡出，不支持的不受影响。

## 浏览器要求

用了 `:has()`、`color-mix()`、`backdrop-filter`、CSS 变量，需要 2023 年之后的 Chrome / Edge / Safari。
旧浏览器上：玻璃白卡片会退回半透明白、选中态退回「文字加粗」，功能不受影响。

