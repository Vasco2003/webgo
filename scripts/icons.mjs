/**
 * 图标抓取与落盘
 *
 * 之前这套逻辑散在 serve.mjs 里，/api/sites 写入时没调用，导致
 * 「分析阶段显示抓到图标 → 提交后缺图标」。
 * 抽出来两处共用。
 */

import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ICON_DIR = join(ROOT, "assets/icons");

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const TIMEOUT = 15000;
const MAX_BYTES = 200 * 1024;
const MIN_SIZE = 16;

function fetchTimeout(url) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), TIMEOUT);
  return fetch(url, {
    signal: c.signal,
    redirect: "follow",
    headers: { "User-Agent": UA },
  }).finally(() => clearTimeout(t));
}

/** 用 magic bytes 判断真实格式（不信 Content-Type） */
export function sniffImage(buf) {
  if (!buf || buf.length < 16) return null;

  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: "png", width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // ICO
  if (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) {
    let best = 0;
    const count = buf.readUInt16LE(4);
    for (let i = 0; i < count && 6 + i * 16 < buf.length; i++) {
      const off = 6 + i * 16;
      const w = buf[off] || 256;
      const h = buf[off + 1] || 256;
      best = Math.max(best, Math.min(w, h));
    }
    return { ext: "ico", width: best || 32, height: best || 32 };
  }
  // SVG
  const head = buf.subarray(0, 1024).toString("utf8");
  if (head.includes("<svg")) {
    return { ext: "svg", width: 32, height: 32 };
  }
  // JPEG / WebP
  if (buf[0] === 0xff && buf[1] === 0xd8) return { ext: "jpg", width: 32, height: 32 };
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") {
    return { ext: "webp", width: 32, height: 32 };
  }
  return null;
}

/** 从 HTML 里抠出所有 icon 链接 */
export function iconLinksFromHtml(html, baseUrl) {
  const out = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = (tag.match(/rel\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
    if (!/icon/i.test(rel)) continue;
    const href = (tag.match(/href\s*=\s*["']([^"']*)["']/i) || [])[1];
    if (!href || href.startsWith("data:")) continue;
    try {
      out.push({
        url: new URL(href.replace(/&amp;/g, "&"), baseUrl).href,
        apple: /apple-touch/i.test(rel),
      });
    } catch {}
  }
  out.sort((a, b) => Number(b.apple) - Number(a.apple));
  return out.map((x) => x.url);
}

/**
 * 按候选列表 + 常见路径依次尝试，最后用第三方图标服务兜底。
 *
 * 为什么要兜底：有些站整站被 Cloudflare 拦住（如 npmjs.com，
 * 连 static-production.npmjs.com 的 favicon 都返回 403），
 * 站内所有路径都拿不到。此时用第三方图标服务（它们有自己的反代与缓存）
 * 才能取到 logo。
 *
 * @param {string[]} candidates 页面里解析到的 icon 链接
 * @param {string} origin       站点 origin
 * @param {string} [host]       纯域名，用于第三方兜底
 */
export async function grabIcon(candidates, origin, host) {
  const tryFetch = async (url) => {
    try {
      const res = await fetchTimeout(url);
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > MAX_BYTES) return null;
      const info = sniffImage(buf);
      if (!info || Math.max(info.width, info.height) < MIN_SIZE) return null;
      return { buf, ...info, source: url };
    } catch {
      return null;
    }
  };

  const queue = [
    ...(candidates || []),
    origin + "/apple-touch-icon.png",
    origin + "/apple-touch-icon-precomposed.png",
    origin + "/favicon-32x32.png",
    origin + "/favicon-192x192.png",
    origin + "/favicon.png",
    origin + "/favicon.ico",
  ];

  const seen = new Set();
  for (const url of queue) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const got = await tryFetch(url);
    if (got) return got;
  }

  /* 第三方兜底：专治整站被反爬拦截的站点 */
  const d = (host || "").trim().replace(/^www\./, "");
  if (d) {
    for (const url of [
      `https://icon.horse/icon/${d}`,
      `https://www.faviconextractor.com/favicon/${d}?larger=true`,
    ]) {
      const got = await tryFetch(url);
      if (got) return { ...got, thirdParty: true };
    }
  }

  return null;
}

/**
 * 给一个站点抓图标并落盘。
 * @param {string} siteUrl  站点地址
 * @param {string[]} candidates 已知的 icon 候选（分析阶段抓到的）
 * @param {string} [idOverride] 指定文件名（不传就用域名）
 * @returns {Promise<null | {file,width,height,bytes,source}>}
 */
export async function fetchIconForSite(siteUrl, candidates = [], idOverride) {
  const origin = new URL(siteUrl).origin;
  let list = candidates;

  // 候选为空就先抓首页解析
  if (!list.length) {
    try {
      const res = await fetchTimeout(origin + "/");
      if (res.ok) {
        const html = Buffer.from(await res.arrayBuffer())
          .subarray(0, 400 * 1024)
          .toString("utf8");
        list = iconLinksFromHtml(html, origin + "/");
      }
    } catch {}
  }

  const host = new URL(siteUrl).hostname.replace(/^www\./, "");
  const got = await grabIcon(list, origin, host);
  if (!got) return null;

  const id =
    idOverride ||
    new URL(siteUrl).hostname.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-");

  await mkdir(ICON_DIR, { recursive: true });
  const rel = `assets/icons/${id}.${got.ext}`;
  await writeFile(join(ROOT, rel), got.buf);

  return {
    file: rel,
    width: got.width,
    height: got.height,
    bytes: got.buf.length,
    source: got.source,
  };
}
