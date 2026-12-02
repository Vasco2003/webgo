/* WEbGO — 搜索页：search.html?q=关键词&cat=分类&tag=标签&sort=popular */
import {
  loadData, loadIcons, setIconMap, initChrome, escapeHtml,
  icon, allSites, matchSite, tagIndex, siteGrid, SORTS,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

const state = {
  q: qs.get("q") || "",
  cat: qs.get("cat") || "",
  tag: qs.get("tag") || "",
  sort: SORTS[qs.get("sort")] ? qs.get("sort") : "popular",
  data: null,
};

function syncUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.cat) p.set("cat", state.cat);
  if (state.tag) p.set("tag", state.tag);
  if (state.sort !== "popular") p.set("sort", state.sort);
  const s = p.toString();
  history.replaceState(null, "", s ? `?${s}` : location.pathname);
}

function results() {
  return allSites(state.data)
    .filter((s) => {
      if (state.cat && s.category.id !== state.cat) return false;
      if (state.tag && !(s.tags || []).includes(state.tag)) return false;
      return matchSite(s, state.q);
    })
    .sort(SORTS[state.sort].fn);
}

function renderFilters() {
  // 分类
  $("#f-cat").innerHTML =
    `<button class="chip${!state.cat ? " active" : ""}" data-cat="">全部分类</button>` +
    state.data.categories
      .map(
        (c) =>
          `<button class="chip${state.cat === c.id ? " active" : ""}" data-cat="${escapeHtml(c.id)}">${icon(c.icon || "layers")}${escapeHtml(c.name)}</button>`
      )
      .join("");

  // 热门标签（前 12）
  const tags = tagIndex(state.data).slice(0, 12);
  $("#f-tag").innerHTML =
    `<button class="chip${!state.tag ? " active" : ""}" data-tag="">全部标签</button>` +
    tags
      .map(
        (t) =>
          `<button class="chip${state.tag === t.tag ? " active" : ""}" data-tag="${escapeHtml(t.tag)}">#${escapeHtml(t.tag)}<span class="tag-n">${t.count}</span></button>`
      )
      .join("");

  // 排序
  $("#f-sort").innerHTML = Object.entries(SORTS)
    .map(
      ([k, v]) =>
        `<button class="chip${state.sort === k ? " active" : ""}" data-sort="${k}">${escapeHtml(v.label)}</button>`
    )
    .join("");
}

function renderResults() {
  const list = results();
  const active = [state.q && `「${state.q}」`, state.cat && state.data.categories.find((c) => c.id === state.cat)?.name, state.tag && `#${state.tag}`]
    .filter(Boolean)
    .join(" · ");

  $("#result-head").innerHTML = `
    <h1>${active ? escapeHtml(active) : "全部资源"}</h1>
    <p class="page-count">${list.length} 个结果 · ${escapeHtml(SORTS[state.sort].label)}</p>`;

  const grid = $("#results");
  grid.innerHTML = list.length
    ? siteGrid(list, { query: state.q })
    : `<p class="empty">没有匹配的资源${state.q ? "，试试更短的关键词" : ""}。</p>`;
}

function bind() {
  // 搜索框
  const input = $("#search");
  input.value = state.q;
  let timer;
  input.addEventListener("input", (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      state.q = e.target.value.trim();
      syncUrl();
      renderResults();
    }, 160);
  });

  // 筛选与排序（事件委托）
  document.addEventListener("click", (e) => {
    const catBtn = e.target.closest("[data-cat]");
    if (catBtn) {
      state.cat = catBtn.dataset.cat;
      syncUrl(); renderFilters(); renderResults(); return;
    }
    const tagBtn = e.target.closest("[data-tag]");
    if (tagBtn) {
      state.tag = tagBtn.dataset.tag;
      syncUrl(); renderFilters(); renderResults(); return;
    }
    const sortBtn = e.target.closest("[data-sort]");
    if (sortBtn) {
      state.sort = sortBtn.dataset.sort;
      syncUrl(); renderFilters(); renderResults(); return;
    }
  });

  // 按 "/" 聚焦
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== input) {
      e.preventDefault();
      input.focus();
    }
  });
}

async function init() {
  initChrome();

  try {
    [state.data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    $("#results").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  renderFilters();
  renderResults();
  bind();
}

document.addEventListener("DOMContentLoaded", init);
