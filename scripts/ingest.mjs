#!/usr/bin/env node
/**
 * WEbGO 资源导入器
 *
 * 一条命令：传入网址，自动抓取页面元信息 → 调 AI 生成中文文案 → 落地图标 → 写入 sites.json
 *
 * 用法：
 *   node scripts/ingest.mjs https://example.com
 *   node scripts/ingest.mjs https://a.com https://b.com        # 批量
 *   node scripts/ingest.mjs https://x.com --dry-run            # 只看结果不写入
 *   node scripts/ingest.mjs https://x.com --category 效率工具   # 强制分类
 *
 * 凭据：从 ~/.pi/agent/models.json 或环境变量读取（见 resolveAiConfig）
 */

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES = join(ROOT, "data/sites.json");
const ICON_DIR = join(ROOT, "assets/icons");
const ICON_MANIFEST = join(ROOT, "data/icons.json");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const HTML_MAX = 600 * 1024;
const FETCH_TIMEOUT = 20000;

/* ============================================================
   1. AI 配置
   ============================================================ */

/** 从 pi 的 models.json 里找 deepseek 的 baseUrl + key */
async function resolveAiConfig() {
  // 环境变量优先
  if (process.env.WEBGO_AI_KEY) {
    return {
      baseUrl: process.env.WEBGO_AI_BASE || "https://api.foxcoding.ai/v1",
      apiKey: process.env.WEBGO_AI_KEY,
      model: process.env.WEBGO_AI_MODEL || "deepseek-v4.1-flash",
    };
  }

  const candidates = [
    join(homedir(), ".pi", "agent", "models.json"),
    join(process.env.APPDATA || "", "pi", "agent", "models.json"),
  ];

  for (const p of candidates) {
    if (!existsSync(p)) continue;
    try {
      const cfg = JSON.parse(await readFile(p, "utf8"));
      const provs = cfg.providers || {};
      // 优先找带 deepseek 的 provider
      for (const [name, prov] of Object.entries(provs)) {
        if (!prov.apiKey) continue;
        const hit = (prov.models || []).find((m) =>
          String(m.id || "").toLowerCase().includes("deepseek")
        );
        if (hit) {
          return {
            baseUrl: prov.baseUrl,
            apiKey: prov.apiKey,
            model: hit.id,
          };
        }
      }
    } catch {
      /* 继续找下一个 */
    }
  }

  throw new Error(
    "找不到 AI 凭据。请设置 WEBGO_AI_KEY，或在 ~/.pi/agent/models.json 里配置"
  );
}

/* ============================================================
   2. 抓取页面元信息
   ============================================================ */

function fetchWithTimeout(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT);
  return fetch(url, {
    ...opts,
    signal: ctrl.signal,
    redirect: "follow",
    headers: { "User-Agent": UA, ...(opts.headers || {}) },
  }).finally(() => clearTimeout(timer));
}

const decodeEntities = (s = "") =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .trim();

/** 取某个 meta 的 content */
function metaContent(html, key) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
    "i"
  );
  const tag = html.match(re)?.[0];
  if (!tag) return null;
  return decodeEntities(tag.match(/content=["']([^"']*)["']/i)?.[1] || "") || null;
}

/** 从 HTML 里解析出资源信息 */
async function scrapeSite(url) {
  const res = await fetchWithTimeout(url, {
    headers: { Accept: "text/html,application/xhtml+xml" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const buf = Buffer.from(await res.arrayBuffer()).subarray(0, HTML_MAX);
  const html = buf.toString("utf8");
  const finalUrl = res.url || url;

  const title =
    metaContent(html, "og:title") ||
    metaContent(html, "twitter:title") ||
    decodeEntities(html.match(/<title[^>]*>([^<]*)/i)?.[1] || "") ||
    null;

  const desc =
    metaContent(html, "og:description") ||
    metaContent(html, "twitter:description") ||
    metaContent(html, "description") ||
    null;

  const siteName = metaContent(html, "og:site_name");
  const ogImage = metaContent(html, "og:image");

  // favicon：取所有 <link rel=*icon*>，按 apple-touch 优先
  const icons = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = (tag.match(/rel\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    if (!/icon/i.test(rel)) continue;
    const href = (tag.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!href || href.startsWith("data:")) continue;
    let abs;
    try {
      abs = new URL(decodeEntities(href), finalUrl).href;
    } catch {
      continue;
    }
    icons.push({ url: abs, apple: /apple-touch/i.test(rel) });
  }
  icons.sort((a, b) => Number(b.apple) - Number(a.apple));

  // 页面里可见的标题（h1）做个补充
  const h1 = decodeEntities(html.match(/<h1[^>]*>([^<]{2,80})/i)?.[1] || "") || null;

  // SPA 站点常常没有 <title>，用 hostname 兜底成可读名
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");
  const fallbackName = host
    .split(".")[0]
    .replace(/[-_]/g, " ")
    .replace(/\w/g, (c) => c.toUpperCase());

  return {
    inputUrl: url,
    finalUrl,
    origin: new URL(finalUrl).origin,
    title,
    siteName,
    desc,
    h1,
    ogImage,
    iconCandidates: icons.map((i) => i.url),
    host,
    fallbackName,
    htmlLength: html.length,
  };
}

/* ============================================================
   3. 调 AI 生成条目
   ============================================================ */

const CATEGORY_HINT = `- 开发工具: 写代码、调试、查文档、版本控制、包管理
- 设计资源: 配色、字体、图标、插画、图片素材、界面设计
- 学习成长: 课程、教程、路线图、练习题、技术书
- 部署托管: 把网站或应用发布到线上、云服务
- 效率工具: 绘图、压缩、格式转换、JSON 处理、截图等日常小工具`;

function buildPrompt(scraped, categories, forcedCategory) {
  const lines = [
    `URL: ${scraped.inputUrl}`,
    scraped.title ? `标题: ${scraped.title}` : null,
    scraped.siteName ? `站点名: ${scraped.siteName}` : null,
    scraped.desc ? `页面描述: ${scraped.desc}` : null,
    scraped.h1 ? `页面主标题: ${scraped.h1}` : null,
    `域名: ${scraped.host}`,
    !scraped.title && !scraped.desc
      ? `注意：这个站点是前端渲染的（SPA），页面里没有可读的标题和描述。请根据域名「${scraped.fallbackName}」和你对这个产品的了解来判断。`
      : null,
  ].filter(Boolean);

  return [
    `为下面这个网站生成一条收录条目，输出纯 JSON，不要任何解释。`,
    ``,
    ...lines,
    ``,
    `字段要求：`,
    `- name: 简洁名称，能保留官方原名就保留（如 "Excalidraw"、"MDN"）`,
    `- desc: 一句话描述，15-22 字，说清"解决什么问题"，不要营销腔`,
    `- why: 为什么值得收录，40-60 字，要具体，讲清它比同类好在哪。不要写"很好用""功能强大"这类空话`,
    `- tags: 2-4 个中文标签，每个 2-4 字`,
    `- category: 只能从下面这些里选一个，填 id`,
    forcedCategory ? `  （已指定为：${forcedCategory}）` : ``,
    ``,
    categories.map((c) => `  ${c.name}: ${c.id}`).join("\n"),
    ``,
    `分类含义：`,
    CATEGORY_HINT,
    ``,
    `- popularity: 0-100 的整数，你的推荐度判断。通用必备工具 85+，小众但有用 60-75`,
    ``,
    `只输出 JSON 对象，不要 markdown 代码块。`,
  ]
    .filter((x) => x !== null)
    .join("\n");
}

async function askAi(ai, prompt) {
  const body = {
    model: ai.model,
    messages: [
      {
        role: "system",
        content:
          "你是资源导航站的编辑，擅长用简洁准确的中文描述工具。只输出 JSON，不输出任何其它文字。",
      },
      { role: "user", content: prompt },
    ],
    max_tokens: 3000,
  };

  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ai.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(`AI 接口 ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  const j = await res.json();
  let text = j.choices?.[0]?.message?.content || "";

  // 容错：模型可能套了 ```json
  text = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

  // 从文本里抠出第一个 JSON 对象
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error(`AI 没有返回 JSON：${text.slice(0, 200)}`);

  return JSON.parse(text.slice(start, end + 1));
}

/* ============================================================
   4. 抓图标
   ============================================================ */

const startsWith = (buf, bytes) => bytes.every((b, i) => buf[i] === b);

function sniffImage(buf) {
  if (!buf || buf.length < 16) return null;
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47])) {
    return { ext: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (startsWith(buf, [0x00, 0x00, 0x01, 0x00])) {
    const w = buf[6] === 0 ? 256 : buf[6];
    return { ext: "ico", width: w, height: w };
  }
  const head = buf.subarray(0, 1024).toString("utf8").trim();
  if (head.includes("<svg")) return { ext: "svg", width: 32, height: 32 };
  return null;
}

async function fetchIcon(candidates, origin) {
  const queue = [];
  for (const c of candidates) queue.push(c);
  for (const p of ["/apple-touch-icon.png", "/favicon-32x32.png", "/favicon.ico"]) {
    queue.push(origin + p);
  }

  const seen = new Set();
  for (const url of queue) {
    if (seen.has(url)) continue;
    seen.add(url);
    try {
      const res = await fetchWithTimeout(url);
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 200 * 1024) continue;
      const info = sniffImage(buf);
      if (!info || Math.max(info.width, info.height) < 16) continue;
      // SVG 直接存，位图转 WebP
      return { buf, ...info, source: url };
    } catch {
      continue;
    }
  }
  return null;
}

/* ============================================================
   5. 主流程
   ============================================================ */

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const catIdx = argv.indexOf("--category");
const FORCED_CAT = catIdx >= 0 ? argv[catIdx + 1] : null;
// 剔除所有以 -- 开头的参数，以及 --category 的值
const CAT_VALUE_INDEX = catIdx >= 0 ? catIdx + 1 : -1;
const urls = argv.filter(
  (a, i) => !a.startsWith("--") && i !== CAT_VALUE_INDEX
);

if (!urls.length) {
  console.error("用法: node scripts/ingest.mjs <url> [url2 ...] [--dry-run] [--category 分类名]");
  process.exit(1);
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

async function main() {
  const ai = await resolveAiConfig();
  console.log(`\nAI: ${ai.model} @ ${ai.baseUrl}\n`);

  const data = JSON.parse(await readFile(SITES, "utf8"));
  let manifest = {};
  if (existsSync(ICON_MANIFEST)) {
    try {
      manifest = JSON.parse(await readFile(ICON_MANIFEST, "utf8"));
    } catch {
      manifest = {};
    }
  }

  await mkdir(ICON_DIR, { recursive: true });

  const existingUrls = new Set(
    data.categories.flatMap((c) => c.sites.map((s) => s.url.replace(/\/$/, "")))
  );

  for (const url of urls) {
    console.log("─".repeat(60));
    console.log("处理:", url);

    try {
      // ① 抓取
      const scraped = await scrapeSite(url);
      console.log(`  抓取: "${(scraped.title || "").slice(0, 50)}" (${scraped.htmlLength}B)`);

      // 去重
      if (existingUrls.has(scraped.finalUrl.replace(/\/$/, ""))) {
        console.log("  跳过: 已存在");
        continue;
      }

      // ② AI 生成
      const prompt = buildPrompt(scraped, data.categories, FORCED_CAT);
      const entry = await askAi(ai, prompt);
      console.log(`  AI: ${entry.name} / ${entry.category} / pop=${entry.popularity}`);
      console.log(`     desc: ${entry.desc}`);
      console.log(`     why : ${entry.why}`);

      // ③ 定位分类
      const wanted = FORCED_CAT || entry.category;
      const cat =
        data.categories.find((c) => c.id === wanted) ||
        data.categories.find((c) => c.name === wanted) ||
        data.categories.find((c) => c.name.includes(wanted)) ||
        data.categories[0];

      // ④ 生成 id
      let id = slugify(entry.name || new URL(scraped.finalUrl).hostname);
      const allIds = new Set(data.categories.flatMap((c) => c.sites.map((s) => s.id)));
      if (allIds.has(id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;

      const site = {
        id,
        name: entry.name || scraped.title || id,
        url: scraped.origin,
        desc: entry.desc,
        tags: Array.isArray(entry.tags) ? entry.tags.slice(0, 4) : [],
        why: entry.why,
        addedAt: new Date().toISOString().slice(0, 10),
        popularity: Math.max(0, Math.min(100, Number(entry.popularity) || 70)),
      };

      // ⑤ 图标
      const icon = await fetchIcon(scraped.iconCandidates, scraped.origin);
      if (icon) {
        // 位图尝试转 webp 需要 sharp，这里直接按原格式存
        const rel = `assets/icons/${id}.${icon.ext}`;
        if (!DRY) {
          await writeFile(join(ROOT, rel), icon.buf);
          manifest[id] = {
            file: rel,
            width: icon.width,
            height: icon.height,
            bytes: icon.buf.length,
            source: icon.source,
          };
        }
        console.log(`  图标: ${icon.width}x${icon.height} ${icon.ext} ${(icon.buf.length / 1024).toFixed(1)}KB`);
      } else {
        console.log("  图标: 未抓到，前端会回退首字母色块");
      }

      // ⑥ 写入
      cat.sites.push(site);
      existingUrls.add(scraped.finalUrl.replace(/\/$/, ""));

      console.log(`  已加入分类: ${cat.name}`);
    } catch (e) {
      console.log(`  失败: ${e.message}`);
    }
  }

  if (DRY) {
    console.log("\n[dry-run] 未写入任何文件");
    return;
  }

  // 排序写入，保持 diff 可读
  const sorted = Object.fromEntries(
    Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b))
  );
  await writeFile(ICON_MANIFEST, JSON.stringify(sorted) + "\n");
  await writeFile(SITES, JSON.stringify(data) + "\n");

  const total = data.categories.reduce((n, c) => n + c.sites.length, 0);
  console.log("\n" + "─".repeat(60));
  console.log(`sites.json 已更新，共 ${total} 个资源`);
  console.log(`icons.json 共 ${Object.keys(sorted).length} 条`);
  console.log("\n下一步:");
  console.log("  git add -A && git commit -m 'feat: 新增资源' && git push");
}

main().catch((e) => {
  console.error("失败:", e.message);
  process.exit(1);
});
