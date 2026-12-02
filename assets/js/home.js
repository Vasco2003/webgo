/* WEbGO — 首页：精选 + 分类概览 + 分类预览 + 全局搜索 */
import {
  loadData, loadIcons, setIconMap, siteGrid, siteCard, matchSite,
  allSites, tagIndex, initChrome, escapeHtml, icon, countUp, skeletonGrid,
} from "./core.js";

const PREVIEW = 4; // 每个分类预览几个
const TOP_TAGS = 14; // 标签云显示几个

const $ = (s) => document.querySelector(s);

function renderCategoryCards(data) {
  $("#cat-grid").innerHTML = data.categories
    .map(
      (cat) => `
      <a class="cat-card" href="category.html?id=${encodeURIComponent(cat.id)}">
        <span class="cat-icon">${icon(cat.icon || "layers")}</span>
        <div class="cat-name">${escapeHtml(cat.name)}</div>
        <div class="cat-desc">${escapeHtml(cat.desc || "")}</div>
        <div class="cat-count">${cat.sites.length} resources →</div>
      </a>`
    )
    .join("");
}

function renderFeatured(data) {
  const ids = data.featured || [];
  if (!ids.length) return;
  const pool = allSites(data);
  const picked = ids
    .map((id) => pool.find((s) => s.id === id))
    .filter(Boolean);
  if (!picked.length) return;

  $("#featured").hidden = false;
  $("#featured-grid").innerHTML = picked.map((s) => siteCard(s)).join("");
}

function renderTagCloud(data) {
  const tags = tagIndex(data).slice(0, TOP_TAGS);
  if (!tags.length) return;
  $("#tags").hidden = false;
  $("#tag-cloud").innerHTML = tags
    .map(
      (t) =>
        `<a class="tag-pill" href="tags.html?tag=${encodeURIComponent(t.tag)}">
           #${escapeHtml(t.tag)}<span class="tag-n">${t.count}</span>
         </a>`
    )
    .join("");
}

function renderSections(data) {
  $("#sections").innerHTML = data.categories
    .map((cat) => {
      const sites = cat.sites.slice(0, PREVIEW);
      const more =
        cat.sites.length > PREVIEW
          ? `<a class="more" href="category.html?id=${encodeURIComponent(cat.id)}">查看全部 ${cat.sites.length} 个 ${icon("arrow-right")}</a>`
          : `<a class="more" href="category.html?id=${encodeURIComponent(cat.id)}">进入分类 ${icon("arrow-right")}</a>`;
      return `
        <section class="category">
          <div class="category-head">
            ${icon(cat.icon || "layers", "cat-ico")}
            <h2>${escapeHtml(cat.name)}</h2>
            <span class="count">${cat.sites.length}</span>
          </div>
          ${siteGrid(sites)}
          ${more}
        </section>`;
    })
    .join("");
}

function renderSearch(data, query) {
  const wrap = $("#search-results");
  const browse = $("#browse");

  if (!query) {
    wrap.hidden = true;
    wrap.innerHTML = "";
    browse.hidden = false;
    return;
  }

  const hits = allSites(data).filter((s) => matchSite(s, query));
  browse.hidden = true;
  wrap.hidden = false;
  wrap.innerHTML = hits.length
    ? `<p class="result-count">找到 <strong>${hits.length}</strong> 个结果</p>
       ${siteGrid(hits, { query })}`
    : `<p class="empty">没有找到匹配「${escapeHtml(query)}」的资源</p>`;
}

async function init() {
  initChrome();
  // 数据到达前先给骨架屏，避免白屏
  const catWrap = $("#cat-grid");
  if (catWrap) catWrap.innerHTML = skeletonGrid(5);

  let data;
  try {
    [data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    $("#cat-grid").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  document.title = `${data.title} · 资源导航`;
  $("#site-title").textContent = data.title;
  $("#site-subtitle").textContent = data.subtitle || "";

  const total = data.categories.reduce((n, c) => n + c.sites.length, 0);
  countUp($("#stat-cats"), data.categories.length);
  countUp($("#stat-sites"), total);

  renderFeatured(data);
  renderCategoryCards(data);
  renderTagCloud(data);
  renderSections(data);

  const search = $("#search");
  search.addEventListener("input", (e) => renderSearch(data, e.target.value.trim()));

  // 回车 / 点击结果 → 跳到独立搜索页（可分享链接）
  search.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && search.value.trim()) {
      location.href = `search.html?q=${encodeURIComponent(search.value.trim())}`;
    }
  });

  // 按 "/" 聚焦搜索，Esc 清空
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== search) {
      e.preventDefault();
      search.focus();
    }
    if (e.key === "Escape" && document.activeElement === search) {
      search.value = "";
      renderSearch(data, "");
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
