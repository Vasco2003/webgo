/* WEbGO — 共享逻辑：数据、卡片、搜索、标签、收藏、主题
 * 纯浏览器 ES 模块，无构建、无依赖。
 */

export const DATA_URL = "data/sites.json";
export const COLLECTIONS_URL = "data/collections.json";
export const ICON_MANIFEST_URL = "data/icons.json";
export const BANNERS_URL = "data/banners.json";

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

/** 首页轮播内容；拿不到就返回空 */
export async function loadBanners() {
  try {
    const res = await fetch(BANNERS_URL, { cache: "no-cache" });
    if (!res.ok) return { items: [] };
    return await res.json();
  } catch {
    return { items: [] };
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
  popular: { label: "按推荐度", fn: (a, b) => (b.popularity || 0) - (a.popularity || 0) },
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

/* ---------- 推荐度 → 星级 ---------- */

const STARS_MAX = 5;

/**
 * popularity（0-100）换算成 1-5 颗星。
 * 分档固定，方便解释；录入仍填 0-100，星级不写回数据。
 *   90+ 五星 · 75-89 四星 · 60-74 三星 · 45-59 二星 · 45 以下一星
 */
const STAR_BANDS = [90, 75, 60, 45];

export function starCount(popularity) {
  const score = Number(popularity);
  if (!Number.isFinite(score)) return 0;
  const index = STAR_BANDS.findIndex((floor) => score >= floor);
  return index === -1 ? 1 : STARS_MAX - index;
}

/**
 * 星级组件：亮星 + 空星，空出的那颗用描边表示。
 * @param {number} popularity 0-100 的推荐度
 * @param {{ label?: boolean, cls?: string }} opts label 为 true 时附带“4/5”文字
 */
export function stars(popularity, { label = false, cls = "" } = {}) {
  const filled = starCount(popularity);
  if (!filled) return "";
  const cells = Array.from({ length: STARS_MAX }, (_, i) =>
    `<span class="star${i < filled ? " on" : ""}">${icon("star")}</span>`
  ).join("");
  const text = label ? `<span class="stars-n">${filled}/${STARS_MAX}</span>` : "";
  const title = `推荐度 ${escapeHtml(String(popularity ?? ""))}/100，${filled} 星`;
  return `<span class="stars${cls ? " " + cls : ""}" title="${title}"
               role="img" aria-label="${title}">${cells}${text}</span>`;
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

/* ---------- 最近浏览（localStorage） ---------- */

const RECENT_KEY = "webgo-recent";
const RECENT_MAX = 4;

/** 最近打开过的站点键，新的在前 */
export function getRecents(limit = RECENT_MAX) {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    return Array.isArray(raw) ? raw.slice(0, limit) : [];
  } catch { return []; }
}

/** 记一次访问；只存键，读取时回数据里查，避免存快照 */
export function recordRecent(key, limit = RECENT_MAX) {
  if (!key) return getRecents(limit);
  const next = [key, ...getRecents(limit).filter((k) => k !== key)].slice(0, limit);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* 隐私模式下写不进去就不记 */
  }
  return next;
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
    toast(nowFav ? "已加入收藏" : "已取消收藏");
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
  } else if (saved) {
    // 清理已下线主题留下的旧值（如 photo），避免卡在无效主题上
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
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

/* ---------- 简洁布局 ----------
 * 两种密度：
 *   完整（默认，不写 data-density）：卡片带描述/标签、显示侧栏、轮播等
 *   简洁（html[data-density="simple"]）：只留图标、名称和最必要的标题
 * 只切换 html 上的属性，视觉全部交给 CSS，切回来零损耗。
 */

const DENSITY_KEY = "webgo-density";
const SIMPLE = "simple";

export const isSimpleLayout = () =>
  document.documentElement.dataset.density === SIMPLE;

/** 首帧前由页面内联脚本先打过一次；这里负责同步按钮状态 */
export function applyStoredDensity() {
  let saved = null;
  try { saved = localStorage.getItem(DENSITY_KEY); } catch { /* 隐私模式 */ }
  if (saved === SIMPLE) document.documentElement.dataset.density = SIMPLE;
  else if (saved !== "full") delete document.documentElement.dataset.density;
  syncDensityButton();
}

/* 切换布局时用哪个元素当「视口锚点」：
   挑当前真正看得到的那一块（部分进入视口即可），让它在切换前后
   停在同一个高度。不能用 #screen-2 整体当锚点 —— 它在两种密度下
   都是从页头开始，高度差很大，拿它算会把用户送到错误的位置。 */
const ANCHOR_SEL = [
  ".category", ".card", ".cat-card", ".banner", ".block", ".rank-row",
  ".log-item", ".col-row", ".collection-card", ".detail-section",
].join(",");

const topbarHeight = () => document.querySelector(".topbar")?.offsetHeight || 0;

function pickAnchor() {
  const vh = window.innerHeight;
  const top = topbarHeight();
  for (const el of document.querySelectorAll(ANCHOR_SEL)) {
    const r = el.getBoundingClientRect();
    // 只认「真的在屏幕上」的元素：已进入视口下方、且还没滑出顶部
    if (r.height > 0 && r.bottom > top + 8 && r.top < vh) return el;
  }
  return null;
}

/** 正文开头（页头之后的第一屏内容）的文档坐标 */
function contentTop() {
  const main = document.querySelector("#screen-2") || document.querySelector("main");
  return main ? main.getBoundingClientRect().top + window.scrollY - topbarHeight() : 0;
}

export function toggleDensity() {
  /* 两种密度下内容高度差很多，页面会整体位移。
     先记下视口锚点的位置，切完再滚回同样的高度，
     否则用户在读某一个分类时一按按钮就被送到别处。 */
  const anchor = pickAnchor();
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
  const scrolled = window.scrollY > 8;

  const next = isSimpleLayout() ? "full" : SIMPLE;
  if (next === SIMPLE) document.documentElement.dataset.density = SIMPLE;
  else delete document.documentElement.dataset.density;
  try { localStorage.setItem(DENSITY_KEY, next); } catch { /* 写不进去就只影响本次 */ }
  syncDensityButton();

  /* 停在页顶就不补偿 —— 一切换应该从页头看起，
     不要跳过页头直接掉进正文。 */
  if (scrolled) {
    const rect = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
    if (rect && rect.height > 0) {
      // 锚点在新布局里还在：把它钉回原来的高度
      const shift = rect.top - anchorTop;
      if (Math.abs(shift) > 1) {
        window.scrollTo(0, Math.max(0, window.scrollY + shift));
      }
    } else {
      // 锚点在新布局里没了（比如轮播被收起）：落到正文开头，比任意位置可预测
      window.scrollTo(0, Math.max(0, contentTop()));
    }
  }

  // 布局变化后有些算宽高的逻辑要重算（首页翻页状态、导航折叠、轮播高度等）
  document.dispatchEvent(new CustomEvent("densitychange", { detail: { simple: next === SIMPLE } }));
}

function syncDensityButton() {
  const btn = document.querySelector("[data-density-toggle]");
  if (!btn) return;
  const simple = isSimpleLayout();
  btn.setAttribute("aria-pressed", String(simple));
  btn.setAttribute("aria-label", simple ? "切回完整布局" : "切换到简洁布局");
  btn.title = simple ? "切回完整布局" : "简洁布局：只留图标和必要标题";
}

/* ---------- Toast ---------- */

function toastHost() {
  let host = document.querySelector(".toast-stack");
  if (!host) {
    host = document.createElement("div");
    host.className = "toast-stack";
    host.setAttribute("role", "status");
    host.setAttribute("aria-live", "polite");
    document.body.appendChild(host);
  }
  return host;
}

export function toast(message, iconName = "star") {
  const host = toastHost();
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `${icon(iconName)}<span>${escapeHtml(message)}</span>`;
  host.appendChild(el);

  setTimeout(() => {
    el.classList.add("out");
    el.addEventListener("animationend", () => el.remove(), { once: true });
  }, 1800);
}

/* ---------- 数字滚动 ---------- */

export function countUp(el, to, duration = 620) {
  if (!el) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { el.textContent = to; return; }
  const start = performance.now();
  const from = 0;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    // easeOutCubic
    const e = 1 - Math.pow(1 - t, 3);
    el.textContent = Math.round(from + (to - from) * e);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- 顶栏滚动阴影 ---------- */

export function initScrollEffects() {
  const bar = document.querySelector(".topbar");
  if (!bar) return;
  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      bar.classList.toggle("scrolled", window.scrollY > 8);
      ticking = false;
    });
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

/* ---------- 骨架屏 ---------- */

export function skeletonGrid(n = 8) {
  return `<div class="grid">${Array.from({ length: n }, () =>
    '<div class="skeleton skeleton-card"></div>').join("")}</div>`;
}

/* ---------- 键盘快捷键 ---------- */

/**
 * /        聚焦搜索框
 * Esc      清空搜索 / 关掉提示
 * g 然后 h 回首页，c 专题，t 标签，r 排行，u 更新，s 搜索，f 收藏
 */
export function initShortcuts() {
  const MAP = {
    h: "index.html", c: "collections.html", t: "tags.html",
    r: "ranking.html", u: "changelog.html", s: "search.html",
    f: "favorites.html", a: "about.html",
  };
  let gPressed = false;
  let gTimer = null;

  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    const typing = tag === "input" || tag === "textarea" || tag === "select"
      || e.target.isContentEditable;

    // Esc：清空并失焦
    if (e.key === "Escape") {
      if (typing && e.target.value) {
        e.target.value = "";
        e.target.dispatchEvent(new Event("input", { bubbles: true }));
      }
      e.target.blur?.();
      gPressed = false;
      return;
    }

    if (typing) return;

    // 首页有两个搜索入口，只聚焦当前启用的那个。
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const input = document.querySelector("#search:enabled, #search-cover-input:enabled");
      if (input) { e.preventDefault(); input.focus(); return; }
    }

    // g 序列
    if (e.key === "g") {
      gPressed = true;
      clearTimeout(gTimer);
      gTimer = setTimeout(() => { gPressed = false; }, 1200);
      return;
    }
    if (gPressed && MAP[e.key]) {
      gPressed = false;
      clearTimeout(gTimer);
      location.href = MAP[e.key];
    }
  });
}

/* ---------- 页面预取 ---------- */

/**
 * 站点内的页面在浏览器空闲时预取，让点击跳转变成"瞬间"。
 * 只预取同源 html，且只做一次；失败静默。
 */
const PREFETCHED = new Set();

export function initPrefetch() {
  const pages = [
    "index.html", "search.html", "collections.html", "tags.html",
    "ranking.html", "changelog.html", "favorites.html", "about.html",
  ];

  const run = () => {
    for (const p of pages) {
      if (PREFETCHED.has(p)) continue;
      if (location.pathname.endsWith("/" + p)) continue; // 当前页跳过
      PREFETCHED.add(p);
      const link = document.createElement("link");
      link.rel = "prefetch";
      link.href = p;
      link.as = "document";
      document.head.appendChild(link);
    }
  };

  // 空闲时再预取，别抢首屏带宽
  if ("requestIdleCallback" in window) {
    requestIdleCallback(run, { timeout: 2500 });
  } else {
    setTimeout(run, 1800);
  }
}

/** 每页调用一次：应用主题 + 应用布局密度 + 绑定切换按钮 + 绑定收藏 + 年份 */
export function initChrome() {
  applyStoredTheme();
  applyStoredDensity();
  document
    .querySelector("[data-theme-toggle]")
    ?.addEventListener("click", toggleTheme);
  document
    .querySelector("[data-density-toggle]")
    ?.addEventListener("click", toggleDensity);
  initFavButtons();
  markYear();
  initBackToTop();
  initScrollEffects();
  initShortcuts();
  initPrefetch();
  initAdminEntry();
}

/* ---------- 管理台入口（仅本地） ----------
 * 管理台依赖 scripts/serve.mjs 抓取页面和调 AI，是本地服务，
 * 线上站（GitHub Pages）里没有 admin.html，所以入口只在本地服务下出现，
 * 免得线上访客点进一个 404。
 */
export function initAdminEntry() {
  const { protocol, hostname } = location;
  const isLocal =
    protocol.startsWith("http") &&
    (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]");
  if (!isLocal) return;
  if (document.querySelector("[data-admin-entry]")) return;

  const nav = document.querySelector(".topnav");
  if (!nav) return;

  const link = document.createElement("a");
  link.href = "admin.html";
  link.dataset.adminEntry = "";
  link.title = "管理台（仅本地可用）";
  link.innerHTML = `${icon("wrench")}管理台`;

  /* 注意：主题按钮现在在 .topnav-fixed 里（固定区，不参与折叠），
     不是 .topnav 的直接子元素。
     往 .topnav 里 insertBefore(toggle) 会抛
     "The node before which the new node is to be inserted is not a child of this node"，
     进而让 initChrome 后续的 initNavCollapse 不执行。
     所以优先插进固定区、放在主题按钮前；找不到固定区再退回 append。 */
  const fixed = nav.querySelector(".topnav-fixed") || nav;
  const toggle = fixed.querySelector("[data-theme-toggle]");
  if (toggle && toggle.parentElement === fixed) {
    fixed.insertBefore(link, toggle);
  } else {
    fixed.appendChild(link);
  }

  // 已在管理台时标记为当前页
  if (/(^|\/)admin\.html$/.test(location.pathname)) link.classList.add("active");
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


/* ---------- 顶部导航自适应折叠 ----------
 *
 * 需求：导航文字必须保留，不能为了塞下搜索框就把文字换成图标。
 *       空间不够时，把后面的项收进「⋯」菜单，点开可以看到。
 *       GitHub 和主题切换永远固定在最右边，不参与折叠。
 *
 * 做法：先全部显示，再逐个测量；放不下就把最靠后的项移进菜单。
 *       用实测宽度而不是写死断点，这样改字号/改项数都不用调阈值。
 */

let navCollapseReady = false;

export function initNavCollapse() {
  const wrap = document.getElementById("topnav-links");
  const more = document.getElementById("topnav-more");
  if (!wrap || !more) return;
  // 幂等：模块加载时已自启动过一次，避免重复绑事件
  if (navCollapseReady) return;
  navCollapseReady = true;

  const btn = more.querySelector(".topnav-more-btn");
  const menu = more.querySelector(".topnav-more-menu");
  const originals = Array.from(wrap.children).map((el) => el.outerHTML);

  let open = false;
  const setOpen = (v) => {
    open = v;
    menu.classList.toggle("open", v);
    btn.setAttribute("aria-expanded", String(v));
  };

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!open);
  });
  document.addEventListener("click", (e) => {
    if (open && !more.contains(e.target)) setOpen(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && open) setOpen(false);
  });

  /* 把导航恢复到「全部展开」的初始状态 */
  const restore = () => {
    wrap.innerHTML = originals.join("");
    more.hidden = true;
    menu.innerHTML = "";
  };

  /* 核心：在一个固定宽度的探针里逐项试排，
     找出「最多能塞下几项」，剩下的放进菜单。
     用探针而不是直接测真实 DOM —— 真实 DOM 会受 flex 收缩影响，测不准。 */
  /* 核心算法
     ------------------------------------------------------------
     要把「导航该折叠几项」和「搜索框该多宽」解耦，否则会震荡：
     折叠一项 -> 导航变窄 -> 搜索框变宽 -> 又能放下 -> 展开 -> 循环。

     所以先定搜索框的期望宽度（按窗口分段，与折叠状态无关），
     剩下的才是导航预算，逐项累加直到超预算。
     ============================================================ */
  const desiredSearch = (barW) => {
    if (barW >= 1400) return 460;
    if (barW >= 1100) return 380;
    if (barW >= 900) return 300;
    if (barW >= 700) return 220;
    return 160;
  };

  let laying = false;

  const layout = () => {
    // 防重入：ResizeObserver 会在 layout 改写 DOM 时再次触发，
    // 若不加保护，restore() 与折叠会互相打断，最终停在「全展开」状态
    if (laying) return;
    laying = true;

    const bar = wrap.closest(".topbar");
    if (!bar) { laying = false; return; }

    restore();

    const search = bar.querySelector(".topbar-search");
    const brand = bar.querySelector(".brand");
    const fixed = bar.querySelector(".topnav-fixed");
    const cs = getComputedStyle(bar);
    const gap = parseFloat(cs.columnGap) || 12;
    const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);

    const barW = bar.getBoundingClientRect().width;
    const brandW = brand ? brand.getBoundingClientRect().width : 0;
    const fixedW = fixed ? fixed.getBoundingClientRect().width : 0;
    const searchVisible = search && getComputedStyle(search).display !== "none";
    const searchW = searchVisible ? desiredSearch(barW) : 0;

    // searchW 只用于预留空间。折叠后由 flex 分配剩余宽度，
    // 不把预算写成行内上限，否则在两个断点之间无法连续伸缩。
    const moreBtnW = 34;

    // gap 数量：brand | search | nav，其中 nav 内部不再额外算
    const gapCount = searchVisible ? 2 : 1;

    /* 导航可用的宽度预算（与折叠状态无关，所以不会震荡） */
    const navBudget = barW - pad - brandW - fixedW - searchW - gap * gapCount;

    const links = Array.from(wrap.querySelectorAll("a"));
    const itemGap = parseFloat(getComputedStyle(wrap).columnGap) || 2;
    const widths = links.map((a) => a.getBoundingClientRect().width);

    /* 逐项累加。需要留出折叠按钮的位置：
       如果后面还有项要折叠，就得给 ⋯ 按钮腾 34px。 */
    let acc = 0;
    let keep = 0;
    for (let i = 0; i < widths.length; i++) {
      const add = widths[i] + (i > 0 ? itemGap : 0);
      const remaining = widths.length - (i + 1);
      const reserve = remaining > 0 ? moreBtnW + itemGap : 0;
      // 预算为负（极窄屏）时必然在这里就 break，keep 保持 0 -> 全部折叠
      if (acc + add + reserve > navBudget) break;
      acc += add;
      keep = i + 1;
    }

    /* 统一收尾：foldFrom(n) 把第 n 项及之后的收进菜单。
       无论走公式估算还是实测兜底，都从这里落地。 */
    /* 一锤定音：保留前 n 项，其余全部收进菜单。
       每次都从 restore 后的完整状态重算，避免多次调用时叠加出错
       （曾出现 460px 下只剩 3/6 项——被折叠两次的项丢了）。 */
    const foldFrom = (n) => {
      restore();
      const all = Array.from(wrap.querySelectorAll("a"));
      const gone = all.slice(n);
      for (const el of gone) el.remove();
      if (!gone.length) return;
      more.hidden = false;
      menu.innerHTML = gone
        .map(
          (el) =>
            `<a href="${el.getAttribute("href")}"${
              el.classList.contains("active") ? ' class="active"' : ""
            }>${el.innerHTML}</a>`
        )
        .join("");
    };

    /* 实测校验：真的溢出了就继续往后折，直到不溢出。
       forceLayout 保证读到的是最新宽度。 */
    /* 溢出判定。
       注意 .topnav-links 有 overflow:hidden 作为纯 CSS 兜底，
       所以不能用 bar.scrollWidth（会被裁掉而恒等）。
       改成累加实际元素宽度 + 与顶栏可用宽度比较。 */
    const overflowNow = () => {
      void bar.offsetWidth;
      const barW = bar.getBoundingClientRect().width;
      const csb = getComputedStyle(bar);
      const pad =
        (parseFloat(csb.paddingLeft) || 0) + (parseFloat(csb.paddingRight) || 0);
      const gap = parseFloat(csb.columnGap) || 0;

      const sum = (sel) => {
        const e = bar.querySelector(sel);
        if (!e || getComputedStyle(e).display === "none") return 0;
        return e.getBoundingClientRect().width;
      };

      const used =
        sum(".brand") + sum(".topbar-search") + sum(".topnav") + pad + gap * 2;
      // 再叠加一个容差，避免浮点误差导致的反复折叠
      return used > barW + 1;
    };

    if (keep >= widths.length) {
      // 公式说放得下，但用实测再确认（线上首屏渲染顺序不同，公式会失准）
      if (!overflowNow()) { laying = false; return; }
      let n = wrap.querySelectorAll("a").length;
      while (n > 0 && overflowNow()) {
        n--;
        foldFrom(n);
      }
      laying = false;
      return;
    }

    foldFrom(keep);

    // 折完再实测一次，仍溢出就继续折（公式可能低估了）
    let n = wrap.querySelectorAll("a").length;
    while (n > 0 && overflowNow()) {
      n--;
      foldFrom(n);
    }

    laying = false;

    /* 稳定性自检：一帧之后再验一次。
       窗口尺寸刚变化时，浏览器可能还没完成布局，
       当前这一次测量结果不可靠（线上表现为「同一宽度时而 6 项全展开」）。
       下一帧若发现仍溢出，就再折一轮。 */
    requestAnimationFrame(() => {
      if (laying || !overflowNow()) return;
      let m = wrap.querySelectorAll("a").length;
      if (m === 0) return;
      while (m > 0 && overflowNow()) {
        m--;
        foldFrom(m);
      }
    });
  };

  let raf = 0;
  let pendingRetry = false;
  const schedule = () => {
    // layout 正在跑：记下来，等它结束再补一次（不能直接丢，否则状态可能是旧的）
    if (laying) { pendingRetry = true; return; }
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      layout();
      if (pendingRetry) {
        pendingRetry = false;
        schedule();
      }
    });
  };

  layout();

  /* 用 ResizeObserver 盯住顶栏本身，而不是只听 window.resize。
     原因：字体加载完 / 管理台链接插入 / 图片导致的重排都会改变顶栏宽度，
     但 window.resize 不会触发，于是折叠停留在旧状态。
     实测线上同一宽度时而正常时而失效，就是漏了这些时机。 */
  const bar = wrap.closest(".topbar");
  if (bar && typeof ResizeObserver !== "undefined") {
    let lastW = 0;
    const ro = new ResizeObserver(() => {
      const w = bar.getBoundingClientRect().width;
      if (Math.abs(w - lastW) < 1 && lastW !== 0) return;
      lastW = w;
      schedule();
    });
    ro.observe(bar);
  }

  window.addEventListener("resize", schedule, { passive: true });

  // 字体加载完宽度会变，强制重算
  if (document.fonts?.ready) document.fonts.ready.then(schedule).catch(() => {});
  // 兜底：布局稳定后再算几遍（首屏异步渲染的站点数据也会改变固定区宽度）
  setTimeout(schedule, 100);
  setTimeout(schedule, 400);
  setTimeout(schedule, 1200);

  /* 持续守卫：首页数据异步渲染、字体切换、管理台链接插入都会改变宽度。
     ResizeObserver 有时漏掉（元素已存在但内部宽度变化），
     这里再用一个低频守卫兜住 —— 只在真的溢出时才触发重排，
     平时几乎零开销。跑满 6 秒后自动停。 */
  let guardTicks = 0;
  const guard = setInterval(() => {
    guardTicks++;
    const bar = wrap.closest(".topbar");
    if (!bar || guardTicks > 60) { clearInterval(guard); return; }
    const over =
      bar.scrollWidth > bar.clientWidth + 1 ||
      document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    if (over && !laying) schedule();
  }, 100);
}

/* 导航折叠必须尽早生效 —— 它挂在 initChrome 里的话，
   要等整个 init() 流程（含数据 fetch）跑完，实测线上 375px 下
   要 2.5 秒后才折叠，期间用户会看到导航全展开 + 横向滚动。
   所以直接在模块加载时启动，DOM 就绪就跑。 */
if (typeof document !== "undefined") {
  const bootNav = () => {
    // 元素可能还没解析出来（脚本在 head / 提前执行），重试直到出现
    if (!document.getElementById("topnav-links")) return false;
    try {
      initNavCollapse();
      return true;
    } catch (e) {
      console.warn("导航折叠初始化失败:", e.message);
      return false;
    }
  };

  const start = () => {
    if (bootNav()) return;
    /* 极端情况：DOMContentLoaded 已过但元素仍未就绪（线上偶发）。
       用 MutationObserver 等到 #topnav-links 出现再启动，
       再加一个短轮询兜底，确保一定跑起来。 */
    if (typeof MutationObserver !== "undefined") {
      const mo = new MutationObserver(() => {
        if (bootNav()) mo.disconnect();
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    }
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      if (bootNav() || tries > 40) clearInterval(timer);  // 最多试 2 秒
    }, 50);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }
}
