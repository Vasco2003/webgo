/* WEbGO — 首页：分类概览 + 搜索 */
import {
  loadData, siteGrid, siteCard, matchSite, initTheme, markYear, escapeHtml,
} from "./core.js";

const PREVIEW = 4; // 每个分类在首页预览几个

const $ = (s) => document.querySelector(s);

function renderCategoryCards(data) {
  const wrap = $("#cat-grid");
  wrap.innerHTML = data.categories
    .map(
      (cat) => `
      <a class="cat-card" href="category.html?id=${encodeURIComponent(cat.id)}">
        <div class="cat-icon">${cat.icon || "📁"}</div>
        <div class="cat-name">${escapeHtml(cat.name)}</div>
        <div class="cat-desc">${escapeHtml(cat.desc || "")}</div>
        <div class="cat-count">${cat.sites.length} 个资源 →</div>
      </a>`
    )
    .join("");
}

function renderSections(data) {
  const wrap = $("#sections");
  wrap.innerHTML = data.categories
    .map((cat) => {
      const sites = cat.sites.slice(0, PREVIEW);
      const more =
        cat.sites.length > PREVIEW
          ? `<a class="more" href="category.html?id=${encodeURIComponent(cat.id)}">查看全部 ${cat.sites.length} 个 →</a>`
          : "";
      return `
        <section class="category">
          <div class="category-head">
            <span class="icon">${cat.icon || "📁"}</span>
            <h2>${escapeHtml(cat.name)}</h2>
            <span class="count">${cat.sites.length} 个</span>
          </div>
          ${siteGrid(sites)}
          ${more}
        </section>`;
    })
    .join("");
}

function renderSearch(data, query) {
  const wrap = $("#search-results");
  if (!query) {
    wrap.hidden = true;
    wrap.innerHTML = "";
    $("#cat-grid").parentElement.hidden = false;
    $("#sections").hidden = false;
    return;
  }
  const hits = data.categories.flatMap((c) =>
    c.sites.filter((s) => matchSite(s, query)).map((s) => ({ ...s, cat: c }))
  );
  $("#cat-grid").parentElement.hidden = true;
  $("#sections").hidden = true;
  wrap.hidden = false;
  wrap.innerHTML = hits.length
    ? `<p class="result-count">找到 ${hits.length} 个结果</p>
       <div class="grid">${hits.map(siteCard).join("")}</div>`
    : `<p class="empty">没有找到匹配「${escapeHtml(query)}」的资源 🔍</p>`;
}

async function init() {
  initTheme();
  markYear();

  let data;
  try {
    data = await loadData();
  } catch (e) {
    $("#cat-grid").parentElement.innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  document.title = `${data.title} · 资源导航`;
  $("#site-title").textContent = data.title;
  $("#site-subtitle").textContent = data.subtitle || "";

  const total = data.categories.reduce((n, c) => n + c.sites.length, 0);
  $("#stat-cats").textContent = data.categories.length;
  $("#stat-sites").textContent = total;

  renderCategoryCards(data);
  renderSections(data);

  const search = $("#search");
  search.addEventListener("input", (e) => renderSearch(data, e.target.value.trim()));
  // 键盘 / 快捷键：按 "/" 聚焦搜索
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== search) {
      e.preventDefault();
      search.focus();
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
