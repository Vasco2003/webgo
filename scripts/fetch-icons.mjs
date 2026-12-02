#!/usr/bin/env node
/**
 * WEbGO 图标抓取器
 * 从 data/sites.json 里的站点直接抓 favicon / apple-touch-icon，落盘到 assets/icons/，
 * 并生成 data/icons.json 清单。这样就摆脱了运行时对 Google favicon 服务的依赖。
 *
 * 用法:
 *   node scripts/fetch-icons.mjs              # 抓取缺失的图标
 *   node scripts/fetch-icons.mjs --force      # 全部重抓
 *   node scripts/fetch-icons.mjs --only github,mdn
 *   node scripts/fetch-icons.mjs --concurrency 12
 *
 * 零依赖，只用 Node 内置能力（fetch / fs / zlib 均不需要额外包）。
 */

import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_FILE = join(ROOT, "data/sites.json");
const ICON_DIR = join(ROOT, "assets/icons");
const MANIFEST = join(ROOT, "data/icons.json");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const MAX_BYTES = 200 * 1024; // 单文件上限 200KB，别把仓库撑爆
const MIN_SIZE = 16; // 小于 16px 的图标视为无效
const HTML_MAX = 400 * 1024; // 只读 HTML 前 400KB 找 <link rel=icon>
const TIMEOUT_MS = 15000;

/* ---------------- 参数 ---------------- */

const argv = process.argv.slice(2);
const FORCE = argv.includes("--force");
const onlyArg = argv.indexOf("--only");
const ONLY = onlyArg >= 0 ? new Set(argv[onlyArg + 1].split(",").map((s) => s.trim())) : null;
const concArg = argv.indexOf("--concurrency");
const CONCURRENCY = concArg >= 0 ? Math.max(1, Number(argv[concArg + 1]) || 8) : 8;

/* ---------------- 工具 ---------------- */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exists(p) {
  try {
    await access(p, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function fetchWithTimeout(url, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  return fetch(url, {
    ...opts,
    signal: ctrl.signal,
    redirect: "follow",
    headers: {
      "User-Agent": UA,
      Accept: "*/*",
      ...(opts.headers || {}),
    },
  }).finally(() => clearTimeout(timer));
}

/* ---------------- 图片识别 ---------------- */

const startsWith = (buf, bytes) => bytes.every((b, i) => buf[i] === b);

/** 通过 magic bytes 判断格式，返回 { ext, size } 或 null */
function sniffImage(buf) {
  if (!buf || buf.length < 16) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A，尺寸在 IHDR
  if (startsWith(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    const w = buf.readUInt32BE(16);
    const h = buf.readUInt32BE(20);
    return { ext: "png", width: w, height: h };
  }

  // ICO: 00 00 01 00，尺寸在 ICONDIRENTRY
  if (startsWith(buf, [0x00, 0x00, 0x01, 0x00]) && buf.length >= 22) {
    const count = buf.readUInt16LE(4);
    let best = { width: 0, height: 0 };
    for (let i = 0; i < count; i++) {
      const off = 6 + i * 16;
      if (off + 16 > buf.length) break;
      // 0 表示 256
      const w = buf[off] === 0 ? 256 : buf[off];
      const h = buf[off + 1] === 0 ? 256 : buf[off + 1];
      if (w * h > best.width * best.height) best = { width: w, height: h };
    }
    if (!best.width) {
      // 退化为 ICONDIR 头里的尺寸
      best = { width: buf[6] || 256, height: buf[7] || 256 };
    }
    return { ext: "ico", ...best };
  }

  // SVG: 文本里有 <svg
  const head = buf.subarray(0, 1024).toString("utf8").trim();
  if (head.startsWith("<?xml") || head.startsWith("<svg") || head.includes("<svg")) {
    if (head.slice(0, 4000).includes("<svg")) {
      // 从 viewBox / width 里猜尺寸，猜不到按 32 算（矢量无所谓）
      const vb = head.match(/viewBox=["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)/i);
      const w = vb ? Math.round(Number(vb[1])) : 32;
      const h = vb ? Math.round(Number(vb[2])) : 32;
      return { ext: "svg", width: w || 32, height: h || 32 };
    }
  }

  // GIF
  if (startsWith(buf, [0x47, 0x49, 0x46, 0x38])) {
    return { ext: "gif", width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }

  // JPEG
  if (startsWith(buf, [0xff, 0xd8, 0xff])) {
    return { ext: "jpg", width: 32, height: 32 };
  }

  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") {
    return { ext: "webp", width: 32, height: 32 };
  }

  return null;
}

/* ---------------- 候选 URL ---------------- */

const COMMON_PATHS = [
  "/apple-touch-icon.png",
  "/apple-touch-icon-precomposed.png",
  "/favicon-32x32.png",
  "/favicon-192x192.png",
  "/favicon.png",
  "/favicon.ico",
];

/** 从 HTML 里抠出所有 <link rel="...icon...">，按声明的尺寸从大到小排 */
function linksFromHtml(html, baseUrl) {
  const out = [];
  const re = /<link\b[^>]*>/gi;
  const tags = html.match(re) || [];
  for (const tag of tags) {
    const rel = (tag.match(/rel\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    if (!/icon/i.test(rel)) continue;

    let href = (tag.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!href) continue;
    href = href.replace(/&amp;/g, "&").trim();
    if (!href || href.startsWith("data:")) continue;

    let abs;
    try {
      abs = new URL(href, baseUrl).href;
    } catch {
      continue;
    }

    // 尺寸权重：apple-touch-icon 最优先（通常 180x180），其次按 sizes 声明
    let score = 1;
    if (/apple-touch/i.test(rel)) score = 300;
    else if (/mask-icon/i.test(rel)) score = 0;
    const sizes = (tag.match(/sizes\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    const m = sizes.match(/(\d+)\s*x\s*(\d+)/i);
    if (m) score = Math.max(score, Number(m[1]));
    if (/svg/i.test(tag) || /\.svg(\?|$)/i.test(abs)) score = Math.max(score, 64);

    out.push({ url: abs, score });
  }
  return out.sort((a, b) => b.score - a.score).map((x) => x.url);
}

/* ---------------- 品牌图标回退（Simple Icons） ---------------- */

/**
 * 很多站会挡住自动抓取（Cloudflare 403）。
 * 最后一级回退：用 Simple Icons 的品牌标志（CC0 / 各品牌商标），
 * 构建期拉下来存本地，运行时依旧零外部请求。
 */
const SIMPLE_ICONS = (slug, color) =>
  `https://cdn.simpleicons.org/${slug}/${color || "currentColor"}`;

/** 站点 id -> Simple Icons slug（仅需给抓不到的那些配） */
const BRAND_FALLBACK = {
  npm: "npm",
  stackoverflow: "stackoverflow",
  dribbble: "dribbble",
  coolors: "coolors",
  googlefonts: "googlefonts",
  "google-fonts": "googlefonts",
  devtools: "googlechrome",
  "chrome-devtools": "googlechrome",
  figma: "figma",
  github: "github",
  unsplash: "unsplash",
  iconify: "iconify",
  freecodecamp: "freecodecamp",
  coursera: "coursera",
  leetcode: "leetcode",
  netlify: "netlify",
  railway: "railway",
  squoosh: "googlechrome",
  tinypng: "tinypng",
  excalidraw: "excalidraw",
  carbon: "carbon",
  vercel: "vercel",
  cloudflare: "cloudflare",
  "cloudflare-pages": "cloudflare",
  "github-pages": "github",
  regex101: "regex",
  caniuse: "caniuse",
  mdn: "mdnwebdocs",
  vscode: "visualstudiocode",
  "rust-book": "rust",
};

/** 用品牌图标兜底；失败返回 null */
async function tryBrandIcon(site) {
  const key = site.id || "";
  const slug = BRAND_FALLBACK[key];
  if (!slug) return null;

  for (const url of [SIMPLE_ICONS(slug, "555555"), SIMPLE_ICONS(slug)]) {
    const got = await tryDownload(url, { minSize: 8 });
    if (got) return { ...got, source: url };
  }
  return null;
}

/* ---------------- 抓单个站 ---------------- */

/** 下载并校验，返回 { buf, ext, width, height } 或 null */
async function tryDownload(url, { minSize = MIN_SIZE } = {}) {
  let res;
  try {
    res = await fetchWithTimeout(url);
  } catch {
    return null;
  }
  if (!res.ok) return null;

  let buf;
  try {
    const ab = await res.arrayBuffer();
    buf = Buffer.from(ab);
  } catch {
    return null;
  }
  if (!buf.length || buf.length > MAX_BYTES) return null;

  const info = sniffImage(buf);
  if (!info) return null;
  if (Math.max(info.width, info.height) < minSize) return null;

  return { buf, ...info };
}

async function fetchIcon(site) {
  const origin = new URL(site.url).origin;

  // 1) 抓首页 HTML，找它自己声明的 icon
  const candidates = [];
  try {
    const res = await fetchWithTimeout(origin + "/", {
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
    if (res.ok) {
      const buf = Buffer.from(await res.arrayBuffer()).subarray(0, HTML_MAX);
      const html = buf.toString("utf8");
      candidates.push(...linksFromHtml(html, res.url || origin + "/"));
    }
  } catch {
    /* HTML 拿不到就走常见路径 */
  }

  // 2) 常见路径兜底
  for (const p of COMMON_PATHS) candidates.push(origin + p);

  // 去重
  const seen = new Set();
  const queue = candidates.filter((u) => !seen.has(u) && seen.add(u));

  for (const url of queue) {
    const got = await tryDownload(url);
    if (got) return { ...got, source: url };
  }

  // 3) 品牌图标兜底
  return tryBrandIcon(site);
}

/* ---------------- 主流程 ---------------- */

async function main() {
  const data = JSON.parse(await readFile(DATA_FILE, "utf8"));
  const sites = data.categories.flatMap((c) => c.sites.map((s) => ({ ...s, cat: c.id })));

  await mkdir(ICON_DIR, { recursive: true });

  let manifest = {};
  if (await exists(MANIFEST)) {
    try {
      manifest = JSON.parse(await readFile(MANIFEST, "utf8"));
    } catch {
      manifest = {};
    }
  }

  const targets = sites.filter((s) => {
    if (ONLY) return ONLY.has(s.id);
    return true;
  });

  console.log(`\n站点总数 ${sites.length}，本次处理 ${targets.length}，并发 ${CONCURRENCY}\n`);

  let ok = 0;
  let skipped = 0;
  const failed = [];

  let cursor = 0;
  async function worker() {
    while (cursor < targets.length) {
      const site = targets[cursor++];
      const key = site.id || site.url;
      const prev = manifest[key];

      // 已有文件且不是 --force 就跳过
      if (!FORCE && prev?.file) {
        if (await exists(join(ROOT, prev.file))) {
          skipped++;
          process.stdout.write(`  跳过  ${site.name}  (${prev.file})\n`);
          continue;
        }
      }

      let got = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          got = await fetchIcon(site);
        } catch {
          got = null;
        }
        if (got) break;
        await sleep(400 * (attempt + 1));
      }

      if (!got) {
        failed.push({ id: key, name: site.name, url: site.url });
        process.stdout.write(`  失败  ${site.name}  (${site.url})\n`);
        continue;
      }

      const safe = key.replace(/[^a-zA-Z0-9._-]/g, "_");
      const rel = `assets/icons/${safe}.${got.ext}`;
      await writeFile(join(ROOT, rel), got.buf);

      manifest[key] = {
        file: rel,
        width: got.width,
        height: got.height,
        bytes: got.buf.length,
        source: got.source,
      };
      ok++;
      process.stdout.write(
        `  下载  ${site.name}  ${got.width}x${got.height} ${got.ext} ${(got.buf.length / 1024).toFixed(1)}KB\n`
      );
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker));

  // 清掉已从 sites.json 移除的条目
  const alive = new Set(sites.map((s) => s.id || s.url));
  for (const k of Object.keys(manifest)) {
    if (!alive.has(k)) delete manifest[k];
  }

  // 排序后写入，便于 diff
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(MANIFEST, JSON.stringify(sorted, null, 2) + "\n");

  console.log(
    `\n完成：下载 ${ok}，跳过 ${skipped}，失败 ${failed.length}，清单共 ${Object.keys(sorted).length} 条`
  );
  if (failed.length) {
    console.log("\n失败的站点（前端会回退到首字母色块）：");
    for (const f of failed) console.log(`  - ${f.name}  ${f.url}`);
  }
  console.log("");
}

main().catch((e) => {
  console.error("抓取失败:", e);
  process.exit(1);
});
