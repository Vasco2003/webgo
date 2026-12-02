/* WEbGO — 共享逻辑：数据、卡片、搜索、标签、收藏、主题
 * 纯浏览器 ES 模块，无构建、无依赖。
 */

export const DATA_URL = "data/sites.json";
export const COLLECTIONS_URL = "data/collections.json";
export const ICON_MANIFEST_URL = "data/icons.json";

/* ---------- 数据 ---------- */

export async function loadData() {
  const res = await fetch(DATA_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error(`加载数据失败（HTTP ${res.status}）`);
  return res.json();
}

/** 本地图标清单：site.id -> { file, width, height }；拿不到就是空对象 */
export async function loadIcons() {
  try {
    const res = await fetch(ICON_MANIFEST_URL, { cache: "no-cache" });
    if (!res.ok) return {};
    return await res.json();
  } catch {
    return {};
  }
}

/** 专题合集；拿不到就返回空 */
export async function loadCollections() {
  try {
    const res = await fetch(COLLECTIONS_URL, { cache: "no-cache" });
    if (!res.ok) return { items: [] };
    return await res.json();
  } catch {
    return { items: [] };
  }
}

/** 扁平化所有站点，并附上所属分类 */
export const allSites = (data) =>
  data.categories.flatMap((c) => c.sites.map((s) => ({ ...s, category: c })));

/** 站点的稳定键：优先 id，否则用 url */
export const keyOf = (site) => site.id || site.url;

/** 按 id 建索引，方便详情页 O(1) 查找 */
export function siteIndex(data) {
  const map = new Map();
  data.categories.forEach((c) =>
    c.sites.forEach((s) => map.set(keyOf(s), { ...s, category: c }))
  );
  return map;
}

/** 同分类的其它站点（详情页"相关推荐"用），按热度排 */
export function relatedSites(data, site, limit = 6) {
  const idx = siteIndex(data);
  const self = idx.get(keyOf(site));
  if (!self) return [];
  const sameCat = self.category.sites
    .filter((s) => keyOf(s) !== keyOf(site))
    .map((s) => ({ ...s, category: self.category }))
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
  return sameCat.slice(0, limit);
}

/** 站点出现在哪些专题里 */
export function collectionsOf(collections, site) {
  const key = keyOf(site);
  return (collections.items || []).filter((it) => it.sites.includes(key));
}

/** 排序方式 */
export const SORTS = {
  popular: { label: "按热度", fn: (a, b) => (b.popularity || 0) - (a.popularity || 0) },
  newest: { label: "按收录时间", fn: (a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")) },
  name: { label: "按名称", fn: (a, b) => a.name.localeCompare(b.name, "zh-Hans-CN") },
};

/* ---------- 工具 ---------- */

/**
 * 图标清单（由 scripts/fetch-icons.mjs 在构建期生成）。
 * 前端只读本地文件，不再请求 Google favicon 服务。
 */
let ICON_MAP = {};

export function setIconMap(map) {
  ICON_MAP = map || {};
}

/** 取本地图标路径；没有则返回 null（调用方回退首字母） */
export function iconFile(site) {
  const entry = ICON_MAP[keyOf(site)];
  return entry?.file || null;
}

/** 取域名，去掉 www. */
export const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www./, ""); }
  catch { return String(url || ""); }
};

export const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

/* ---------- 搜索 ---------- */

/** 关键词匹配：名称 / 描述 / 域名 / 标签 */
export function matchSite(site, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    site.name.toLowerCase().includes(q) ||
    (site.desc || "").toLowerCase().includes(q) ||
    site.url.toLowerCase().includes(q) ||
    (site.tags || []).some((t) => t.toLowerCase().includes(q))
  );
}

/**
 * 把查询词高亮（先转义再包裹，避免 XSS）
 * 只高亮名称与描述，避免破坏 URL
 */
export function highlight(text, query) {
  const safe = escapeHtml(text || "");
  if (!query) return safe;
  const q = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return safe.replace(new RegExp(q, "gi"), (m) => `<mark>${m}</mark>`);
}

/* ---------- 标签 ---------- */

/** 汇总所有标签及出现次数，按次数降序 */
export function tagIndex(data) {
  const map = new Map();
  data.categories.forEach((c) =>
    c.sites.forEach((s) =>
      (s.tags || []).forEach((t) => map.set(t, (map.get(t) || 0) + 1))
    )
  );
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/* ---------- 收藏（localStorage） ---------- */

const FAV_KEY = "webgo-favs";
const FAV_EVENT = "webgo-favs-change";

export function getFavs() {
  try {
    const raw = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
}

export const isFav = (site) => getFavs().includes(keyOf(site));

export function toggleFav(site) {
  const key = keyOf(site);
  const favs = getFavs();
  const i = favs.indexOf(key);
  if (i >= 0) favs.splice(i, 1);
  else favs.push(key);
  localStorage.setItem(FAV_KEY, JSON.stringify(favs));
  document.dispatchEvent(new CustomEvent(FAV_EVENT, { detail: { key, fav: i < 0 } }));
  return i < 0;
}

/** 订阅收藏变化，返回取消订阅函数 */
export function onFavChange(handler) {
  document.addEventListener(FAV_EVENT, handler);
  return () => document.removeEventListener(FAV_EVENT, handler);
}

/* ---------- 卡片渲染 ---------- */

/** 站点卡片 */
export const ICONS = "assets/vendor/icons.svg";

export function icon(name, cls = "") {
  return `<svg class="icon${cls ? " " + cls : ""}" aria-hidden="true"><use href="${ICONS}#i-${name}"></use></svg>`;
}

/** 卡片左侧图示：优先本地图标，缺失则用首字母色块 */
function avatarInner(site, initial) {
  const file = iconFile(site);
  const fallback = `<span class="favicon-fallback">${escapeHtml(initial)}</span>`;
  if (!file) return fallback;

  // 按 id 分配固定的色相，让首字母色决也有辨识度
  const hue = [...(site.name || "?")].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return `<img class="favicon" src="${escapeHtml(file)}" alt="" loading="lazy"
               style="--hue:${hue}"
               onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'favicon-fallback',textContent:'${escapeHtml(initial)}',style:'--hue:${hue}'}))"/>`;
}

export function siteCard(site, { query = "" } = {}) {
  const key = escapeHtml(keyOf(site));
  const href = escapeHtml(site.url);
  const detail = `site.html?id=${encodeURIComponent(keyOf(site))}`;
  const fav = isFav(site);
  const initial = (site.name || "?").trim().charAt(0).toUpperCase();
  const tags = (site.tags || [])
    .slice(0, 3)
    .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
    .join("");

  return `
    <div class="card" data-key="${key}">
      <a class="card-link" href="${detail}">
        <span class="card-avatar" aria-hidden="true">
          ${avatarInner(site, initial)}
        </span>
        <span class="card-body">
          <span class="name">${highlight(site.name, query)}</span>
          <span class="desc">${highlight(site.desc || "", query)}</span>
          ${tags ? `<span class="tags">${tags}</span>` : ""}
        </span>
      </a>
      <a class="card-ext" href="${href}" target="_blank" rel="noopener"
         aria-label="在新标签打开 ${escapeHtml(site.name)}" title="直接打开站点">${icon("external-link")}</a>
      <button class="fav" type="button" data-fav="${key}"
              aria-pressed="${fav}" aria-label="${fav ? "取消收藏" : "收藏"}"
              title="${fav ? "取消收藏" : "收藏"}">${icon("star")}</button>
    </div>`;
}

export function siteGrid(sites, opts = {}) {
  if (!sites.length) return "";
  return `<div class="grid">${sites.map((s) => siteCard(s, opts)).join("")}</div>`;
}

/** 全局绑定收藏按钮（事件委托，一次即可） */
export function initFavButtons() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fav]");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const key = btn.dataset.fav;
    const site = { id: key, url: key };
    const nowFav = toggleFav(site);
    btn.setAttribute("aria-pressed", String(nowFav));
    btn.setAttribute("aria-label", nowFav ? "取消收藏" : "收藏");
    btn.title = nowFav ? "取消收藏" : "收藏";
  });
}

/* ---------- 主题 ---------- */

const THEME_KEY = "webgo-theme";

const prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches;

const currentTheme = () =>
  document.documentElement.dataset.theme || (prefersDark() ? "dark" : "light");

export function applyStoredTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") {
    document.documentElement.dataset.theme = saved;
  }
  syncThemeButton();
}

export function toggleTheme() {
  const next = currentTheme() === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  syncThemeButton();
}

function syncThemeButton() {
  const btn = document.querySelector("[data-theme-toggle]");
  if (!btn) return;
  const dark = currentTheme() === "dark";
  btn.innerHTML = icon(dark ? "sun" : "moon");
  btn.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
}

/** 每页调用一次：应用主题 + 绑定切换按钮 + 绑定收藏 + 年份 */
export function initChrome() {
  applyStoredTheme();
  document
    .querySelector("[data-theme-toggle]")
    ?.addEventListener("click", toggleTheme);
  initFavButtons();
  markYear();
  initBackToTop();
}

export function markYear() {
  const el = document.getElementById("year");
  if (el) el.textContent = new Date().getFullYear();
}

/* ---------- 回到顶部 ---------- */

function initBackToTop() {
  const btn = document.querySelector("[data-back-to-top]");
  if (!btn) return;
  const onScroll = () => {
    btn.classList.toggle("show", window.scrollY > 600);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  btn.addEventListener("click", () =>
    window.scrollTo({ top: 0, behavior: "smooth" })
  );
  onScroll();
}
