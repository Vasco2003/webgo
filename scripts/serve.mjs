#!/usr/bin/env node
/**
 * WEbGO 本地管理服务
 *
 * 解决两个纯静态站做不到的事：
 *   1. 抓目标网站的 HTML（浏览器有 CORS 限制）
 *   2. 调 AI 接口（api.foxcoding.ai 不返回 CORS 头）
 *
 * 用法：
 *   node scripts/serve.mjs            # 默认 http://localhost:8787
 *   node scripts/serve.mjs --port 9000
 *
 * 做的事情：
 *   · 提供静态文件（整个站点）
 *   · POST /api/analyze  { url }  → 抓取 + AI 生成条目，返回 JSON
 *   · POST /api/commit   { site } → 写入 data/sites.json（并抓图标）
 *   · GET  /api/sites           → 当前清单
 *   · DELETE /api/sites/:id      → 删除条目
 *
 * 不需要 GitHub token —— 因为写的是本地文件，push 由你自己做。
 */

import { createServer } from "node:http";
import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { initApi, handleApi, getDb } from "./api.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITES = join(ROOT, "data/sites.json");
const ICONS_JSON = join(ROOT, "data/icons.json");
const ICON_DIR = join(ROOT, "assets/icons");

const PORT = (() => {
  const i = process.argv.indexOf("--port");
  return i >= 0 ? Number(process.argv[i + 1]) || 8787 : 8787;
})();

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const HTML_MAX = 600 * 1024;
const TIMEOUT = 20000;

/* ============================================================
   AI 配置
   ============================================================ */

/** 收集 models.json 里所有可用模型（附带 provider 的 baseUrl / key） */
async function listAiModels() {
  const out = [];
  for (const p of [
    join(homedir(), ".pi", "agent", "models.json"),
    join(process.env.APPDATA || "", "pi", "agent", "models.json"),
  ]) {
    if (!existsSync(p)) continue;
    try {
      const cfg = JSON.parse(await readFile(p, "utf8"));
      for (const [name, prov] of Object.entries(cfg.providers || {})) {
        if (!prov.apiKey) continue;
        for (const m of prov.models || []) {
          if (!m.id) continue;
          out.push({
            id: m.id,
            provider: name,
            baseUrl: prov.baseUrl,
            _key: prov.apiKey,
          });
        }
      }
    } catch {}
  }
  // 环境变量兜底
  if (process.env.WEBGO_AI_KEY) {
    out.push({
      id: process.env.WEBGO_AI_MODEL || "deepseek-v4.1-flash",
      provider: "env",
      baseUrl: process.env.WEBGO_AI_BASE || "https://api.foxcoding.ai/v1",
      _key: process.env.WEBGO_AI_KEY,
    });
  }
  return out;
}

/**
 * 取 AI 配置。
 * modelId 传了就优先用它；否则用 deepseek（保持原行为）。
 * 模型切换是"临时偏好"，不改 models.json。
 */
async function resolveAi(modelId) {
  const all = await listAiModels();
  if (!all.length) {
    throw new Error("找不到 AI 凭据（~/.pi/agent/models.json 里没有可用模型）");
  }
  let hit = null;
  if (modelId) {
    hit = all.find((m) => m.id === modelId);
    if (!hit) throw new Error(`模型「${modelId}」不可用，请在管理台重新选择`);
  } else {
    hit = all.find((m) => String(m.id).toLowerCase().includes("deepseek")) || all[0];
  }
  return { baseUrl: hit.baseUrl, apiKey: hit._key, model: hit.id };
}

/* ============================================================
   抓取
   ============================================================ */

function fetchTimeout(url, opts = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), TIMEOUT);
  return fetch(url, {
    ...opts,
    signal: c.signal,
    redirect: "follow",
    headers: { "User-Agent": UA, ...(opts.headers || {}) },
  }).finally(() => clearTimeout(t));
}

const unescapeHtml = (s = "") =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
   .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").trim();

function metaOf(html, key) {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*>`,
    "i"
  );
  const tag = html.match(re)?.[0];
  if (!tag) return null;
  return unescapeHtml(tag.match(/content=["']([^"']*)["']/i)?.[1] || "") || null;
}

/* 判断响应是不是"反爬挑战页"（Cloudflare / 人机校验）。
   这类页面返回 403 或 200，但正文只有 "Just a moment..." 之类的空壳，
   抓下来也没内容可用。*/
function looksLikeChallenge(html) {
  if (!html) return false;
  const head = html.slice(0, 4000).toLowerCase();
  return (
    head.includes("just a moment") ||
    head.includes("cf-browser-verification") ||
    head.includes("cf_chl_opt") ||
    head.includes("enable javascript and cookies") ||
    head.includes("attention required") ||
    head.includes("checking your browser") ||
    head.includes("ddos-guard") ||
    head.includes("_incapsula_resource")
  );
}

async function scrape(url) {
  const res = await fetchTimeout(url, { headers: { Accept: "text/html" } });

  /* 目标站被反爬拦下时，不要直接失败。
     这里降级：只留域名，让 AI 靠域名判断是什么站。
     （模型换了也没用 —— 403 发生在抓取阶段，AI 还没被调用） */
  if (!res.ok) {
    const blocked = res.status === 403 || res.status === 429 || res.status === 503;
    if (!blocked) throw new Error(`目标站返回 HTTP ${res.status}`);
    let host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch {}
    return {
      inputUrl: url, finalUrl: url,
      origin: (() => { try { return new URL(url).origin; } catch { return ""; } })(),
      host,
      title: null, desc: null, bodyText: "",
      siteName: host,
      iconCandidates: host ? [`https://${host}/favicon.ico`] : [],
      blocked: true,
      blockedReason: `目标站返回 HTTP ${res.status}，被反爬拦截（Cloudflare 等）`,
    };
  }

  const html = Buffer.from(await res.arrayBuffer()).subarray(0, HTML_MAX).toString("utf8");
  const finalUrl = res.url || url;
  const origin = new URL(finalUrl).origin;
  const host = new URL(finalUrl).hostname.replace(/^www\./, "");

  /* 有些站返回 200，但正文其实是 Cloudflare 的 "Just a moment..." 挑战页。
     这种情况同 403 一样降级处理，只留域名给 AI 判断。 */
  if (looksLikeChallenge(html)) {
    return {
      inputUrl: url, finalUrl, origin, host,
      title: null, desc: null, bodyText: "",
      siteName: host,
      iconCandidates: [`https://${host}/favicon.ico`],
      blocked: true,
      blockedReason: "目标站返回了人机校验页（Cloudflare 等），没拿到正文",
    };
  }

  const title =
    metaOf(html, "og:title") || metaOf(html, "twitter:title") ||
    unescapeHtml(html.match(/<title[^>]*>([^<]*)/i)?.[1] || "") || null;

  const desc =
    metaOf(html, "og:description") || metaOf(html, "twitter:description") ||
    metaOf(html, "description") || null;

  // 抓取页面正文可读文本，给 AI 更多上下文
  let bodyText = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  bodyText = unescapeHtml(bodyText).slice(0, 1500);

  // 图标候选
  const icons = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = (tag.match(/rel\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    if (!/icon/i.test(rel)) continue;
    const href = (tag.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!href || href.startsWith("data:")) continue;
    try {
      icons.push({ url: new URL(unescapeHtml(href), finalUrl).href, apple: /apple-touch/i.test(rel) });
    } catch {}
  }
  icons.sort((a, b) => Number(b.apple) - Number(a.apple));

  return {
    inputUrl: url, finalUrl, origin, host, title, desc, bodyText,
    siteName: metaOf(html, "og:site_name"),
    iconCandidates: icons.map((i) => i.url),
  };
}

/* ============================================================
   AI 生成
   ============================================================ */

function buildPrompt(s, categories) {
  const NL = String.fromCharCode(10);
  // 分类说明由数据驱动：categories 里每个分类自带 desc，不再硬编码
  const list = categories
    .map((c) => `- ${c.id}｜${c.name}：${c.desc || "(无说明)"}`)
    .join(String.fromCharCode(10));

  return `你是资源导航站的分类编辑。请把下面这个网站归入最合适的分类，并生成条目。只输出 JSON。

【网址】${s.inputUrl}
【域名】${s.host}
${s.title ? `【页面标题】${s.title}` : ""}
${s.siteName ? `【站点名】${s.siteName}` : ""}
${s.desc ? `【页面描述】${s.desc}` : ""}
${s.bodyText ? `${NL}【页面正文摘录】${NL}${s.bodyText}` : ""}

【可选分类】
${list}

【怎么选分类】
第一步：这个网站的主要形态是什么？
  · 是一个「内容平台」吗（看视频、看文章、听音乐、逛社区）？
    → 先在这里分流，不要因为内容涉及技术就归到技术分类
  · 是一个「干活用的工具」吗（写代码、做设计、发布上线）？
    → 归到对应的技术分类
  · 是一个「解决日常问题的服务」吗？
    → 生活实用

第二步：按形态对号入座

▸ 内容平台（用户来消费内容，不是来干活的）
  - 视频平台、影视剧、动漫、直播          → film（影视娱乐）
  - 影视评分、片单、找片源                → film
  - 音乐、播客、电台                      → film
  - 文字社区、问答、论坛（知乎/Reddit 类）  → life（生活实用）
  - 纯娱乐、猎奇、互动玩具                → fun（有意思）

▸ 干活用的工具
  - 写代码、调试、查文档、版本控制、包管理  → dev（开发工具）
  - 配色、字体、图标、插画、图片素材、界面设计 → design（设计资源）
  - 系统学技术：课程、教程、路线图、练习题  → learn（学习成长）
  - 发布上线、云服务、托管                → deploy（部署托管）
  - 与内容无关的通用小工具（压缩/转格式/截图/笔记） → toolbox（效率工具）

▸ 日常服务
  - 吃饭、出行、健康、查资料、知识管理      → life（生活实用）

第三步：三个最容易错的情况

  ① 视频/内容站，即使内容全是编程教学，也是 film 不是 dev
     例：B 站（综合视频）、YouTube、慕课网视频区 → film
     判断依据：用户是"来看东西"的，不是"来写代码"的

  ② 问答/社区站，即使话题偏技术，也是 life 不是 dev
     例：知乎、V2EX、Reddit → life

  ③ 通用笔记/知识库，是 toolbox 不是 dev
     例：Obsidian、Notion、印象笔记 → toolbox（如果偏个人知识管理可考虑 life）

第四步：只依据「网站主页在做什么」判断，不要被页面上的技术词汇带偏。
如果主页既有技术内容又有娱乐内容，看它最主要的那部分。

【输出字段】
- name：简洁名称，保留官方原名
- desc：一句话描述，15-22 字，说清"解决什么问题"或"提供什么"
- why：为什么值得收录，40-60 字，具体，讲清比同类好在哪，不要"很好用"这类空话
- tags：2-4 个中文标签，每个 2-5 字
- category：从上面【可选分类】里选一个 id，必须完全匹配
- popularity：0-100 整数。通用必备 85+，好用 70-85，小众有用 55-70

只输出 JSON，不要 markdown 代码块，不要任何解释：
{"name":"","desc":"","why":"","tags":[],"category":"","popularity":80}`;
}

/** 校验 AI 返回的分类是否合法；不合法就按名称模糊匹配，再不行报错 */
function normalizeCategory(raw, categories) {
  const v = String(raw || "").trim().toLowerCase();
  if (!v) return null;

  // 1) id 精确
  if (categories.some((c) => c.id === v)) return v;

  // 2) 中文名精确
  const byName = categories.find((c) => c.name === raw);
  if (byName) return byName.id;

  // 3) 包含匹配（AI 可能返回 "开发工具" 或 "dev 开发工具"）
  const byFuzzy = categories.find(
    (c) => v.includes(c.id) || String(raw).includes(c.name)
  );
  if (byFuzzy) return byFuzzy.id;

  return null;
}

async function askAi(ai, prompt) {
  const res = await fetch(`${ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${ai.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ai.model,
      messages: [
        { role: "system", content: "你是资源导航站编辑，只输出 JSON，不输出其它文字。" },
        { role: "user", content: prompt },
      ],
      max_tokens: 3000,
    }),
  });
  if (!res.ok) throw new Error(`AI ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = await res.json();
  let text = (j.choices?.[0]?.message?.content || "").trim();
  text = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0) throw new Error("AI 没返回 JSON");
  return JSON.parse(text.slice(a, b + 1));
}

/* ============================================================
   图标
   ============================================================ */

const sniff = (b) => {
  if (!b || b.length < 16) return null;
  if (b[0] === 0x89 && b[1] === 0x50) return { ext: "png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0 && b[1] === 0 && b[2] === 1) return { ext: "ico", w: b[6] || 256, h: b[7] || 256 };
  if (b.subarray(0, 200).toString("utf8").includes("<svg")) return { ext: "svg", w: 32, h: 32 };
  return null;
};

/**
 * 抓站点图标。
 *
 * 之前只会拼 origin + /favicon.ico，遇到 Cloudflare 全站拦截的站
 * （如 npmjs.com，连 static-production.npmjs.com 都是 403）就必然失败。
 *
 * 现在分三步：
 *   1. 页面里解析到的 <link rel=icon> 候选
 *   2. 几个常见站内路径
 *   3. 第三方图标服务兜底（它们自己有反代/缓存，能拿到被墙站的图标）
 */
async function grabIcon(candidates, origin, host) {
  const tryFetch = async (u) => {
    try {
      const r = await fetchTimeout(u);
      if (!r.ok) return null;
      const b = Buffer.from(await r.arrayBuffer());
      if (!b.length || b.length > 200 * 1024) return null;
      const info = sniff(b);
      if (!info || Math.max(info.w, info.h) < 16) return null;
      return { buf: b, ...info, source: u };
    } catch {
      return null;
    }
  };

  // 1 + 2：站内候选
  const local = [];
  for (const c of candidates) local.push(c);
  if (origin) {
    for (const p of [
      "/apple-touch-icon.png",
      "/apple-touch-icon-precomposed.png",
      "/favicon.ico",
      "/favicon.png",
    ]) {
      local.push(origin + p);
    }
  }

  const seen = new Set();
  for (const u of local) {
    if (seen.has(u)) continue;
    seen.add(u);
    const got = await tryFetch(u);
    if (got) return got;
  }

  // 3：第三方兜底
  const d = (host || "").trim();
  if (d) {
    for (const u of [
      `https://icon.horse/icon/${d}`,
      `https://www.faviconextractor.com/favicon/${d}?larger=true`,
    ]) {
      const got = await tryFetch(u);
      if (got) return { ...got, thirdParty: true };
    }
  }

  return null;
}

/* ============================================================
   HTTP 服务
   ============================================================ */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
};

function send(res, code, body, type = "application/json; charset=utf-8") {
  res.writeHead(code, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 2e6) reject(new Error("请求体过大"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("请求体不是合法 JSON"));
      }
    });
    req.on("error", reject);
  });
}

async function readJson(p, fallback = {}) {
  try {
    return JSON.parse(await readFile(p, "utf8"));
  } catch {
    return fallback;
  }
}

function slugify(s) {
  return String(s).toLowerCase()
    .replace(/^https?:\/\//, "").replace(/^www\./, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = decodeURIComponent(url.pathname);

  /* ---------- 请求体只读一次，后面共用 ---------- */

  let BODY = null;
  const getBody = async () => {
    if (BODY === null) {
      BODY =
        req.method === "POST" || req.method === "PATCH" || req.method === "PUT"
          ? await readBody(req)
          : {};
    }
    return BODY;
  };

  /* ---------- 数据接口（数据库） ---------- */

  if (path.startsWith("/api/")) {
    try {
      const r = await handleApi(path, req.method, await getBody(), url.searchParams);
      if (r) return send(res, r.status || 200, r);
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  }

  /* ---------- 抓取 / AI 接口 ---------- */

  /* ---------- 模型列表 ---------- */

  if (path === "/api/models" && req.method === "GET") {
    try {
      const all = await listAiModels();
      const def =
        all.find((m) => String(m.id).toLowerCase().includes("deepseek"))?.id ||
        all[0]?.id ||
        null;
      return send(res, 200, {
        default: def,
        models: all.map((m) => ({ id: m.id, provider: m.provider })),
      });
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  }

  /* 探测某个模型当前是否可用（用极小的请求验证密钥和模型 id） */
  if (path === "/api/models/check" && req.method === "POST") {
    try {
      const { model } = await getBody();
      const ai = await resolveAi(model);
      const res2 = await fetchTimeout(
        `${ai.baseUrl.replace(/\/$/, "")}/chat/completions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${ai.apiKey}`,
          },
          body: JSON.stringify({
            model: ai.model,
            messages: [{ role: "user", content: "hi" }],
            max_tokens: 4,
          }),
        }
      );
      if (res2.ok) return send(res, 200, { ok: true, model: ai.model });
      const txt = (await res2.text()).slice(0, 200);
      return send(res, 200, {
        ok: false,
        model: ai.model,
        status: res2.status,
        reason:
          res2.status === 401
            ? "API 密钥无效或该模型未在当前网关开通"
            : res2.status === 404
            ? "该模型不存在"
            : `HTTP ${res2.status}`,
        detail: txt,
      });
    } catch (e) {
      return send(res, 200, { ok: false, reason: e.message });
    }
  }

  if (path === "/api/analyze" && req.method === "POST") {
    try {
      const body = await getBody();
      const target = body.url;
      if (!target) return send(res, 400, { error: "缺少 url" });

      const data = await readJson(SITES);
      const ai = await resolveAi(body.model);

      console.log(`\n[分析] ${target}`);
      const scraped = await scrape(target);
      console.log(`  抓取: "${(scraped.title || "").slice(0, 50)}" 正文 ${scraped.bodyText.length} 字`);

      const entry = await askAi(ai, buildPrompt(scraped, data.categories));
      console.log(`  AI 原始分类: ${entry.category}`);

      const catId = normalizeCategory(entry.category, data.categories);
      if (!catId) {
        console.log(`  分类不合法，拒绝: ${entry.category}`);
        return send(res, 422, {
          error: `AI 返回了不存在的分类「${entry.category}」，请重试或手动指定`,
        });
      }
      entry.category = catId;
      const catName = data.categories.find((c) => c.id === catId)?.name || catId;
      console.log(`  已归入: ${catId}（${catName}） | ${entry.name} | ${entry.popularity}`);

      // 预检图标：分析阶段就告诉用户能不能抓到
      let iconPreview = null;
      try {
        const got = await grabIcon(scraped.iconCandidates, scraped.origin, scraped.host);
        if (got) {
          iconPreview = {
            ok: true,
            width: got.w,
            height: got.h,
            ext: got.ext,
            bytes: got.buf.length,
            source: got.source,
          };
          console.log(`  图标预检: ${got.w}x${got.h} ${got.ext} ${(got.buf.length / 1024).toFixed(1)}KB`);
        } else {
          iconPreview = { ok: false, reason: "页面上没找到可用的图标文件" };
          console.log("  图标预检: 未找到");
        }
      } catch (e) {
        iconPreview = { ok: false, reason: e.message };
        console.log("  图标预检失败:", e.message);
      }

      send(res, 200, {
        ok: true,
        icon: iconPreview,
        entry: {
          name: entry.name || scraped.title || scraped.host,
          url: scraped.origin,
          desc: entry.desc || scraped.desc || "",
          why: entry.why || "",
          tags: Array.isArray(entry.tags) ? entry.tags : [],
          category: entry.category || data.categories[0]?.id || "",
          popularity: Number(entry.popularity) || 70,
        },
        meta: {
          title: scraped.title,
          desc: scraped.desc,
          host: scraped.host,
          iconCandidates: scraped.iconCandidates,
          /* 抓取被反爬拦截时告知前端：AI 只拿到域名，
             条目内容置信度低，需要人工核对 */
          blocked: !!scraped.blocked,
          blockedReason: scraped.blockedReason || null,
        },
        model: ai.model,
      });
    } catch (e) {
      console.error("  失败:", e.message);
      send(res, 500, { error: e.message });
    }
    return;
  }

  if (path === "/api/commit" && req.method === "POST") {
    try {
      const { entry } = await getBody();
      if (!entry?.url || !entry?.name) return send(res, 400, { error: "缺少 name 或 url" });

      const data = await readJson(SITES);
      const manifest = await readJson(ICONS_JSON);

      const norm = (u) => String(u).replace(/\/$/, "");
      const dup = data.categories.flatMap((c) => c.sites)
        .find((s) => norm(s.url) === norm(entry.url));
      if (dup) return send(res, 409, { error: `已存在：${dup.name}` });

      let id = slugify(entry.name || new URL(entry.url).hostname);
      const ids = new Set(data.categories.flatMap((c) => c.sites.map((s) => s.id)));
      if (ids.has(id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;

      const cat = data.categories.find((c) => c.id === entry.category) || data.categories[0];

      // 抓图标
      let iconInfo = null;
      try {
        const origin = new URL(entry.url).origin;
        const host = new URL(entry.url).hostname.replace(/^www\./, "");
        const got = await grabIcon(entry.iconCandidates || [], origin, host);
        if (got) {
          await mkdir(ICON_DIR, { recursive: true });
          const rel = `assets/icons/${id}.${got.ext}`;
          await writeFile(join(ROOT, rel), got.buf);
          manifest[id] = {
            file: rel, width: got.w, height: got.h,
            bytes: got.buf.length, source: got.source,
          };
          iconInfo = manifest[id];
          console.log(`  图标: ${rel} (${(got.buf.length / 1024).toFixed(1)}KB)`);
        }
      } catch (e) {
        console.log("  图标失败:", e.message);
      }

      cat.sites.push({
        id,
        name: entry.name,
        url: entry.url,
        desc: entry.desc || "",
        tags: (entry.tags || []).slice(0, 4),
        why: entry.why || "",
        addedAt: new Date().toISOString().slice(0, 10),
        popularity: Math.max(0, Math.min(100, Number(entry.popularity) || 70)),
      });

      await writeFile(SITES, JSON.stringify(data, null, 2) + "\n");
      await writeFile(ICONS_JSON, JSON.stringify(manifest, null, 2) + "\n");

      const total = data.categories.reduce((n, c) => n + c.sites.length, 0);
      console.log(`  已写入，共 ${total} 个资源`);
      send(res, 200, { ok: true, id, category: cat.name, total, icon: iconInfo });
    } catch (e) {
      send(res, 500, { error: e.message });
    }
    return;
  }

  if (path === "/api/sites" && req.method === "GET") {
    const data = await readJson(SITES);
    const manifest = await readJson(ICONS_JSON);
    const list = data.categories.flatMap((c) =>
      c.sites.map((s) => ({ ...s, catId: c.id, catName: c.name, icon: manifest[s.id]?.file || null }))
    );
    send(res, 200, { total: list.length, sites: list, categories: data.categories.map((c) => ({ id: c.id, name: c.name })) });
    return;
  }

  if (path.startsWith("/api/sites/") && req.method === "DELETE") {
    try {
      const id = path.split("/").pop();
      const data = await readJson(SITES);
      const manifest = await readJson(ICONS_JSON);

      let removed = null;
      for (const c of data.categories) {
        const i = c.sites.findIndex((s) => s.id === id);
        if (i >= 0) {
          removed = c.sites.splice(i, 1)[0];
          break;
        }
      }
      if (!removed) return send(res, 404, { error: "没找到" });

      await writeFile(SITES, JSON.stringify(data, null, 2) + "\n");
      if (manifest[id]) {
        delete manifest[id];
        await writeFile(ICONS_JSON, JSON.stringify(manifest, null, 2) + "\n");
      }
      send(res, 200, { ok: true, removed: removed.name });
    } catch (e) {
      send(res, 500, { error: e.message });
    }
    return;
  }

  if (path.startsWith("/api/")) return send(res, 404, { error: "未知接口" });

  /* ---------- 静态文件 ---------- */

  let file = path === "/" ? "/index.html" : path;
  const abs = join(ROOT, file);
  if (!abs.startsWith(ROOT)) return send(res, 403, "Forbidden", "text/plain");

  try {
    const st = await stat(abs);
    if (st.isDirectory()) return send(res, 404, "Not found", "text/plain");
    const buf = await readFile(abs);
    send(res, 200, buf, MIME[extname(abs)] || "application/octet-stream");
  } catch {
    // 兜底到 404.html
    try {
      send(res, 404, await readFile(join(ROOT, "404.html")), MIME[".html"]);
    } catch {
      send(res, 404, "Not found", "text/plain");
    }
  }
});

/** 端口被占用时：能自动换端口就换，换不了给清晰提示 */
/** 端口被占用时给出可操作的提示，而不是抛一堆栈 */
function listen(port) {
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.log("");
      console.log("  端口 " + port + " 已被占用。");
      console.log("  多半是上一次的 serve.mjs 还在后台跑。停掉它：");
      console.log("");
      console.log("    Windows:      netstat -ano | findstr :" + port);
      console.log("                  taskkill /PID <上面查到的PID> /F");
      console.log("    macOS/Linux:  lsof -ti:" + port + " | xargs kill");
      console.log("");
      console.log("  或者直接换个端口：");
      console.log("    node scripts/serve.mjs --port " + (port + 1));
      console.log("");
      process.exit(1);
    }
    throw err;
  });

  server.listen(port, () => {
    console.log("");
    console.log("  WEbGO 本地管理服务");
    console.log("  ─────────────────────────────────────");
    console.log("    管理台   http://localhost:" + port + "/admin.html");
    console.log("    首页     http://localhost:" + port + "/");
    console.log("");
    console.log("  接口：");
    console.log("    POST   /api/analyze   { url }      抓取 + AI 生成");
    console.log("    POST   /api/commit    { entry }    写入 sites.json");
    console.log("    GET    /api/sites                  当前清单");
    console.log("    DELETE /api/sites/:id              删除条目");
    console.log("");
    console.log("  直接改本地文件，之后自己 git push。");
    console.log("  按 Ctrl+C 停止。");
    console.log("");

    // 自动打开浏览器（--no-open 可关闭）
    if (!process.argv.includes("--no-open")) {
      const url = "http://localhost:" + port + "/admin.html";
      const cmd =
        process.platform === "win32" ? `start "" "${url}"`
        : process.platform === "darwin" ? `open "${url}"`
        : `xdg-open "${url}"`;
      import("node:child_process").then(({ exec }) => {
        exec(cmd, () => {});
      }).catch(() => {});
    }
  });
}

// Ctrl+C 优雅退出，确保端口被释放
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    console.log("");
    console.log("  已停止。");
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 800);
  });
}

// 先初始化数据库，再开始监听
initApi()
  .then(() => listen(PORT))
  .catch((e) => {
    console.error("数据库初始化失败:", e.message);
    process.exit(1);
  });
