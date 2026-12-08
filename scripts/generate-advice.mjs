/**
 * scripts/generate-advice.mjs
 *
 * 每天由 GitHub Actions 跑一次：让模型写好「晴/多云/阴/雨/雪 × 大众化/过渡/贴身」这 15 条建议，
 * 结果写进 data/advice-ai.json，前端只读这个文件。
 *
 * 为什么是「离线生成 + 静态 JSON」而不是前端直接调模型：
 *   1. 前端直连会把 API key 暴露在浏览器里，任何人在 DevTools 里都能抄走；
 *   2. 大多数模型接口不开 CORS，浏览器里根本调不通；
 *   3. 计划书本来写的就是「每天固定时间后台跑一次，用户打开页面读存好的内容」。
 *
 * 用法：
 *   AI_API_KEY=sk-xxx node scripts/generate-advice.mjs
 *   （AI_BASE 默认 https://api.deepseek.com，AI_MODEL 默认 deepseek-chat）
 * 没有 AI_API_KEY 时：打印一行提示后正常退出，不改动任何文件。
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "data", "advice-ai.json");

const API_KEY = process.env.AI_API_KEY || "";
const BASE = (process.env.AI_BASE || "https://api.deepseek.com").replace(/\/+$/, "");
const MODEL = process.env.AI_MODEL || "deepseek-chat";

const SKIES = {
  sunny: "晴，天光足，正午晒",
  cloudy: "多云，时有太阳，风不大",
  overcast: "阴，日照少，湿气偏重",
  rain: "下雨，地面湿，风冷",
  snow: "下雪，气温低，路面滑",
};

const STAGES = {
  mass: {
    label: "大众化",
    rule: "用户刚开始用，几乎没有自己的记录。只依据公开的气象生活指数和常见常识，不要去提用户的个人档案。",
  },
  bridge: {
    label: "过渡",
    rule: "用户已经记录了一两周，开始掺入自己的规律。可以引用档案里的自我描述（用 {profile} 这个占位符，前端会替换成档案里的话）。",
  },
  close: {
    label: "贴身",
    rule: "用户记录得足够多了，建议以他自己的规律为主。同样可以用 {profile} 占位符，但语气要更像「按你之前的情况」。",
  },
};

const SYSTEM = `你在给一位大学生写「今天适合这样过」的三条建议：穿、吃、做。

硬性规则：
1. 只写可能性和倾向（"可能""试试""可以先"），不写因果，不做任何医学判断，不使用"诊断/治疗/病情"这类词。
2. 每条 40 到 80 个汉字，落到今天的具体天气上，不写空话。
3. 可用占位符：{temp} 当天温度、{wind} 风向风级、{profile} 用户档案摘要。不要自己编具体气温数字。
4. 不用"你应该"，改成"可以先""不妨"。
5. 只输出 JSON，不要任何解释，格式：
{"wear":"穿什么","eat":"吃什么","do":"做什么"}`;

function buildUser(sky, stage) {
  return [
    `今天天气：${SKIES[sky]}`,
    `用户当前阶段：${STAGES[stage].label}`,
    `阶段规则：${STAGES[stage].rule}`,
    "请按 JSON 输出三条建议。",
  ].join("\n");
}

function bad(text) {
  if (typeof text !== "string") return "不是字符串";
  const t = text.trim();
  if (t.length < 12) return "太短";
  if (t.length > 160) return "太长";
  if (/诊断|治疗|病情|确诊/.test(t)) return "出现医学判断";
  if (/你应该/.test(t)) return "出现命令式";
  return "";
}

async function callModel(sky, stage) {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.8,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: buildUser(sky, stage) },
      ],
    }),
  });

  if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content || "";
  const json = JSON.parse(raw);

  for (const k of ["wear", "eat", "do"]) {
    const why = bad(json[k]);
    if (why) throw new Error(`${k} 不合格（${why}）：${String(json[k]).slice(0, 40)}`);
  }
  return { wear: json.wear.trim(), eat: json.eat.trim(), do: json.do.trim() };
}

async function withRetry(fn, times = 3) {
  let last;
  for (let i = 0; i < times; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw last;
}

async function main() {
  if (!API_KEY) {
    console.log("没有 AI_API_KEY，跳过生成（现有 data/advice-ai.json 保持不动）。");
    return;
  }

  const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { items: {} };
  const items = { ...(old.items || {}) };
  const failed = [];

  for (const sky of Object.keys(SKIES)) {
    for (const stage of Object.keys(STAGES)) {
      const key = `${sky}|${stage}`;
      try {
        items[key] = await withRetry(() => callModel(sky, stage));
        console.log(`OK    ${key}`);
      } catch (e) {
        failed.push(`${key}: ${e.message}`);
        console.log(`FAIL  ${key} -> ${e.message}`);
      }
      // 别把接口打爆
      await new Promise((r) => setTimeout(r, 800));
    }
  }

  if (failed.length) console.log(`\n有 ${failed.length} 条失败，保留它们上一次的结果：\n` + failed.join("\n"));

  const out = {
    generatedAt: new Date().toISOString(),
    model: MODEL,
    note: "由 scripts/generate-advice.mjs 生成；前端读不到或不匹配时退回 data/advice.js 的模板。",
    items,
  };
  writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log(`\n写入 ${OUT}，共 ${Object.keys(items).length} 条。`);
}

main().catch((e) => {
  console.error("生成失败：", e);
  process.exit(1);
});
