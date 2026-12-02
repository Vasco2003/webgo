/* WEbGO — 共享逻辑：数据加载、站点卡片、主题切换
 * 纯浏览器模块，无构建、无依赖。
 */

export const DATA_URL = "data/sites.json";

export async function loadData() {
  const res = await fetch(DATA_URL, { cache: "no-cache" });
  if (!res.ok) throw new Error(`加载数据失败（HTTP ${res.status}）`);
  return res.json();
}

export const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return url; }
};

export const faviconOf = (url) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(url))}&sz=64`;

export const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

/** 站点卡片 HTML（返回值可直接拼进 innerHTML） */
export function siteCard(site) {
  const href = escapeHtml(site.url);
  return `
    <a class="card" href="${href}" target="_blank" rel="noopener">
      <div class="name">
        <img class="favicon" src="${faviconOf(href)}" alt="" loading="lazy"
             onerror="this.style.display='none'"/>
        <span>${escapeHtml(site.name)}</span>
      </div>
      <div class="desc">${escapeHtml(site.desc || "")}</div>
      <div class="host">${escapeHtml(hostOf(href))}</div>
    </a>`;
}

export function siteGrid(sites) {
  return `<div class="grid">${sites.map(siteCard).join("")}</div>`;
}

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

export const allSites = (data) =>
  data.categories.flatMap((c) => c.sites.map((s) => ({ ...s, category: c })));

/* ---------- 主题 ---------- */

const THEME_KEY = "webgo-theme";

export function applyStoredTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === "light" || saved === "dark") {
    document.documentElement.dataset.theme = saved;
  }
  syncThemeButton();
}

export function toggleTheme() {
  const root = document.documentElement;
  const current =
    root.dataset.theme ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const next = current === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  syncThemeButton();
}

function syncThemeButton() {
  const btn = document.querySelector("[data-theme-toggle]");
  if (!btn) return;
  const dark =
    document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme &&
      matchMedia("(prefers-color-scheme: dark)").matches);
  btn.textContent = dark ? "☀️" : "🌙";
  btn.setAttribute("aria-label", dark ? "切换到浅色模式" : "切换到深色模式");
}

/** 在页面脚本里调用一次，绑定主题按钮 */
export function initTheme() {
  applyStoredTheme();
  document
    .querySelector("[data-theme-toggle]")
    ?.addEventListener("click", toggleTheme);
}

export function markYear() {
  const el = document.getElementById("year");
  if (el) el.textContent = new Date().getFullYear();
}
