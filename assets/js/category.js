/* WEbGO — 分类页：category.html?id=xxx */
import {
  loadData, siteGrid, matchSite, initTheme, markYear, escapeHtml,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

async function init() {
  initTheme();
  markYear();

  let data;
  try {
    data = await loadData();
  } catch (e) {
    $("#page").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  const cat =
    data.categories.find((c) => c.id === qs.get("id")) || data.categories[0];
  if (!cat) {
    $("#page").innerHTML = `<p class="empty">还没有任何分类。</p>`;
    return;
  }

  document.title = `${cat.name} · ${data.title}`;
  $("#crumb-current").textContent = cat.name;
  $("#cat-title").textContent = `${cat.icon || "📁"} ${cat.name}`;
  $("#cat-desc").textContent = cat.desc || "";
  $("#cat-count").textContent = `${cat.sites.length} 个资源`;

  // 兄弟分类切换
  $("#siblings").innerHTML = data.categories
    .map(
      (c) =>
        `<a class="chip${c.id === cat.id ? " active" : ""}" href="category.html?id=${encodeURIComponent(c.id)}">${c.icon || "📁"} ${escapeHtml(c.name)}</a>`
    )
    .join("");

  const listEl = $("#list");
  const emptyEl = $("#empty");
  const draw = (query) => {
    const sites = cat.sites.filter((s) => matchSite(s, query));
    listEl.innerHTML = sites.length ? siteGrid(sites) : "";
    emptyEl.hidden = sites.length > 0;
  };
  draw("");

  const search = $("#search");
  search.addEventListener("input", (e) => draw(e.target.value.trim()));
  search.placeholder = `在「${cat.name}」中搜索…`;
}

document.addEventListener("DOMContentLoaded", init);
