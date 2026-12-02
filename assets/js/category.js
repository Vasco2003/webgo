/* WEbGO — 分类页：category.html?id=xxx */
import {
  loadData, loadIcons, setIconMap, siteGrid, matchSite, tagIndex,
  initChrome, escapeHtml, icon,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

async function init() {
  initChrome();

  let data;
  try {
    [data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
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
  const titleEl = $("#cat-title");
  titleEl.innerHTML = `${icon(cat.icon || "layers")}<span>${escapeHtml(cat.name)}</span>`;
  $("#cat-desc").textContent = cat.desc || "";
  $("#cat-count").textContent = `${cat.sites.length} 个资源`;

  // 兄弟分类切换
  $("#siblings").innerHTML = data.categories
    .map(
      (c) =>
        `<a class="chip${c.id === cat.id ? " active" : ""}" href="category.html?id=${encodeURIComponent(c.id)}">${icon(c.icon || "layers")}${escapeHtml(c.name)}</a>`
    )
    .join("");

  // 本分类的标签（可点，等价于用该标签过滤本分类）
  const tags = tagIndex({ categories: [cat] });
  const tagBar = $("#cat-tags");
  if (tags.length) {
    tagBar.hidden = false;
    tagBar.innerHTML =
      `<button class="tag-chip active" data-tag="">全部</button>` +
      tags
        .map(
          (t) =>
            `<button class="tag-chip" data-tag="${escapeHtml(t.tag)}">#${escapeHtml(t.tag)}<span class="tag-n">${t.count}</span></button>`
        )
        .join("");
  }

  const listEl = $("#list");
  const emptyEl = $("#empty");
  const search = $("#search");

  let activeTag = "";

  const draw = () => {
    const query = search.value.trim();
    const sites = cat.sites.filter(
      (s) =>
        matchSite(s, query) &&
        (!activeTag || (s.tags || []).includes(activeTag))
    );
    listEl.innerHTML = siteGrid(sites, { query });
    emptyEl.hidden = sites.length > 0;
    $("#shown-count").textContent = sites.length === cat.sites.length
      ? ""
      : `已筛选 ${sites.length} / ${cat.sites.length}`;
  };

  tagBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tag]");
    if (!btn) return;
    activeTag = btn.dataset.tag;
    tagBar.querySelectorAll(".tag-chip").forEach((b) =>
      b.classList.toggle("active", b === btn)
    );
    draw();
  });

  search.addEventListener("input", draw);
  search.placeholder = `在「${cat.name}」中搜索…`;
  draw();
}

document.addEventListener("DOMContentLoaded", init);
