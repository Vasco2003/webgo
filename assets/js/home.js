/* WEbGO — 首页：全局搜索与分类目录 */
import {
  loadData, loadIcons, setIconMap, siteGrid, matchSite,
  allSites, tagIndex, initChrome, escapeHtml, icon, countUp, skeletonGrid,
  keyOf, hostOf, getRecents, recordRecent, siteIndex, stars, loadBanners,
  isSimpleLayout, iconFile, loadCollections,
} from "./core.js";
import { createBanner, renderBanner } from "./banner.js";

const TOP_TAGS = 10;
const RAIL_HITS = 3;
const RAIL_RECENT = 4; // 最近浏览保留几条

const $ = (s) => document.querySelector(s);
const detailHref = (site) => "site.html?id=" + encodeURIComponent(keyOf(site));

function siteMark(site) {
  const file = iconFile(site);
  const initial = escapeHtml((site.name || "?").slice(0, 1));
  return file ? `<img src="${escapeHtml(file)}" alt="" />` : initial;
}

// 首屏只使用站点自带的图标，不用不相关的配图。
function renderShortcuts(featured) {
  if (!featured.length) return;
  $("#featured-shortcuts").innerHTML = featured.slice(0, 6).map((site) => `
    <a href="${detailHref(site)}" title="${escapeHtml(site.desc || site.name)}">
      <span class="pick-icon" aria-hidden="true">${siteMark(site)}</span>
      <span class="pick-name">${escapeHtml(site.name)}</span>
    </a>`).join("");
  $(".hero-picks").hidden = false;
}

// 只关联收录了当前资源的专题；匹配数相同时沿用数据中的顺序。
function renderTopic(items, visible) {
  const link = $("#related-topic");
  let best = null;
  let score = 0;
  for (const item of items) {
    const overlap = item.sites.filter((id) => visible.has(id)).length;
    if (overlap > score) {
      best = item;
      score = overlap;
    }
  }
  link.hidden = !best;
  if (!best) return;
  link.href = "collections.html?id=" + encodeURIComponent(best.id);
  link.style.setProperty("--topic-color", /^#[0-9a-f]{6}$/i.test(best.accent) ? best.accent : "var(--accent)");
  link.innerHTML = `
    <span class="topic-label">${icon(escapeHtml(best.icon || "layers"))}专题${icon("arrow-right")}</span>
    <strong>${escapeHtml(best.name)}</strong>
    <span>${escapeHtml(best.summary || "")}</span>`;
}

// 一次只展示一组资源。切换分类不跳页，分类页仍可通过标题旁的链接进入。
function initDirectory(data) {
  const filters = $("#category-filters");
  const picker = $("#category-select");
  const results = $("#directory-sites");
  const link = $("#category-link");
  const sites = siteIndex(data);
  const featured = (data.featured || []).map((id) => sites.get(id)).filter(Boolean);
  renderShortcuts(featured);
  const groups = [...data.categories];
  if (featured.length) groups.push({ name: "精选推荐", desc: "日常最常用的几个", sites: featured });

  // 专题独立加载；返回时按用户当前选择匹配，不阻塞目录。
  let visible = new Set();
  let topics = [];
  loadCollections().then((collections) => {
    topics = collections.items || [];
    renderTopic(topics, visible);
  });

  const buttons = groups.map((group) => {
    picker.add(new Option(group.name));
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = group.name;
    const count = document.createElement("span");
    count.textContent = group.sites.length;
    button.append(count);
    button.setAttribute("aria-controls", results.id);
    if (group.desc) button.title = group.desc;
    button.addEventListener("click", () => select(group));
    filters.append(button);
    return button;
  });

  picker.addEventListener("change", () => select(groups[picker.selectedIndex]));
  function select(group) {
    picker.selectedIndex = groups.indexOf(group);
    buttons.forEach((button, i) => {
      button.setAttribute("aria-pressed", String(groups[i] === group));
    });
    $("#category-desc").textContent = group.desc || "";
    link.hidden = !group.id;
    if (group.id) {
      link.href = "category.html?id=" + encodeURIComponent(group.id);
      link.innerHTML = "进入分类 " + icon("arrow-right");
    }
    visible = new Set(group.sites.map(keyOf));
    renderTopic(topics, visible);
    renderHot(data, visible);
    results.innerHTML = group.sites.length ? siteGrid(group.sites) : '<p class="empty">暂无资源</p>';
  }
  if (groups.length) {
    select(groups.find((group) => group.sites.length) || groups[0]);
  } else {
    results.innerHTML = '<p class="empty">暂无资源</p>';
    picker.hidden = filters.hidden = true;
  }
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

function renderSearch(data, query) {
  const wrap = $("#search-results");
  const browse = $("#browse");
  const suggestions = $("#rail-hits");
  suggestions.hidden = !query;
  if (!query) {
    wrap.hidden = true;
    wrap.innerHTML = "";
    browse.hidden = false;
    return;
  }

  const hits = allSites(data).filter((s) => matchSite(s, query));
  // 首屏提供少量直达链接；第二屏显示完整结果，不在下方重复列出。
  suggestions.innerHTML = hits.length
    ? hits.slice(0, RAIL_HITS).map((s) => railRow(s, s.category?.name || "")).join("")
    : `<li><a href="search.html?q=${encodeURIComponent(query)}">到搜索页看全部</a></li>`;
  browse.hidden = true;
  wrap.hidden = false;
  wrap.innerHTML = hits.length
    ? `<p class="result-count">找到 <strong>${hits.length}</strong> 个结果</p>
       ${siteGrid(hits, { query })}`
    : `<p class="empty">没有找到匹配「${escapeHtml(query)}」的资源</p>`;
}

/* ---------- 大图轮播 ---------- */

async function renderBannerBlock(data) {
  const el = $("#banner");
  if (!el) return;
  let banners;
  try {
    banners = await loadBanners();
  } catch {
    return; // 拿不到就不显示，不阻塞首页
  }
  const cfg = createBanner(banners, { data });
  if (!cfg || !cfg.items.length) return;

  el.hidden = false;
  renderBanner(el, cfg.items, {
    reduceMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
}

/* ---------- 快捷入口 ---------- */

function railRow(site, label, isHtml = false) {
  const tail = isHtml ? label : escapeHtml(label);
  return `<li><a href="${detailHref(site)}"><span class="rail-icon" aria-hidden="true">${siteMark(site)}</span><span class="rail-name">${escapeHtml(site.name)}</span><span class="rail-tag">${tail}</span></a></li>`;
}

/** 最近浏览：只记键，读的时候回数据里查，避免存快照 */
function renderRecent(data) {
  const pool = siteIndex(data);
  const sites = getRecents(RAIL_RECENT)
    .map((key) => pool.get(key))
    .filter(Boolean);
  const block = $("#rail-recent");
  if (!block) return;
  block.hidden = sites.length === 0;
  if (!sites.length) return;
  $("#rail-recent-list").innerHTML = sites
    .map((s) => railRow(s, s.category ? s.category.name : ""))
    .join("");
}

/** 热门速览：按推荐度取前几个，用星级显示；没有这个字段就用域名 */
function renderHot(data, visible) {
  const top = allSites(data)
    .filter((site) => !visible.has(keyOf(site)))
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
    .slice(0, 5);
  $("#rail-hot").closest("section").hidden = !top.length;
  $("#rail-hot").innerHTML = top
    .map((s) =>
      railRow(
        s,
        typeof s.popularity === "number" ? stars(s.popularity) : hostOf(s.url),
        typeof s.popularity === "number"
      )
    )
    .join("");
}

/** 点站内详情链接时先记一笔；从详情页后退时再刷新一次（bfcache 不会重跑 init） */
function initRecentTracking(data) {
  const pool = siteIndex(data);
  document.addEventListener("click", (e) => {
    const link = e.target.closest('a[href^="site.html?id="]');
    if (!link) return;
    const key = decodeURIComponent(link.getAttribute("href").replace("site.html?id=", ""));
    if (!pool.has(key)) return;
    recordRecent(key, RAIL_RECENT);
  });
  addEventListener("pageshow", () => renderRecent(data));
}

/* 封面和正文之间翻一屏；正文内部、简洁布局保留原生滚动。 */
function initCoverScroll() {
  const hero = $("#hero");
  const cover = $("#search-cover-input");
  const top = $("#search");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let height = hero.offsetHeight;
  let frame = 0;
  let destination = 0;

  // 翻页、拖动滚动条和历史恢复共用实际滚动位置，不另存页码。
  function syncChrome() {
    const simple = isSimpleLayout();
    const content = simple || window.scrollY >= height / 2;
    if (cover.disabled === content && top.disabled !== content &&
        hero.inert === (content && !simple)) return;
    const [from, to] = content ? [cover, top] : [top, cover];
    const focused = document.activeElement === from;
    document.body.classList.toggle("on-content", content);
    document.documentElement.style.setProperty("--hp", content ? "1" : "0");
    hero.inert = content && !simple;
    from.disabled = true;
    to.disabled = false;
    if (focused) {
      to.focus({ preventScroll: true });
      to.setSelectionRange(from.selectionStart, from.selectionEnd);
    }
  }

  function flip(target) {
    if (frame || isSimpleLayout()) return;
    destination = target;
    const start = window.scrollY;
    const distance = target * height - start;
    const time = performance.now();
    function step(now) {
      const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now - time) / 620));
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3;
      window.scrollTo(0, start + distance * eased);
      syncChrome();
      frame = t < 1 ? requestAnimationFrame(step) : 0;
    }
    step(time);
  }

  const canFlip = (down, y = window.scrollY) => down
    ? y < height / 2
    : y >= height / 2 && y <= height + 2;

  let wheel = 0;
  let lastWheel = 0;
  window.addEventListener("wheel", (e) => {
    if (isSimpleLayout() || e.ctrlKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (frame) { e.preventDefault(); return; }
    const down = e.deltaY > 0;
    if (!canFlip(down)) { wheel = 0; return; }
    e.preventDefault();
    if (e.timeStamp - lastWheel > 140 || wheel * e.deltaY < 0) wheel = 0;
    lastWheel = e.timeStamp;
    wheel += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height : 1);
    if (Math.abs(wheel) >= 24) {
      wheel = 0;
      flip(down ? 1 : 0);
    }
  }, { passive: false });

  window.addEventListener("keydown", (e) => {
    if (isSimpleLayout() || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.isContentEditable || e.target.closest?.("input, textarea, select, button")) return;
    const down = ["ArrowDown", "PageDown", " "].includes(e.key) && !e.shiftKey;
    const up = ["ArrowUp", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey);
    if ((!down && !up) || (!frame && !canFlip(down))) return;
    e.preventDefault();
    flip(down ? 1 : 0);
  });

  // 根据手势起点判断翻页方向，避免原生惯性把页面先推过中点。
  let touch = null;
  window.addEventListener("touchstart", (e) => {
    touch = null;
    if (isSimpleLayout() || e.touches.length !== 1 || window.scrollY > height + 2) return;
    const { clientX, clientY } = e.touches[0];
    touch = { x: clientX, y: clientY, scroll: window.scrollY };
  }, { passive: true });
  function swipe(point) {
    if (!touch) return 0;
    const dy = touch.y - point.clientY;
    return Math.abs(dy) > Math.abs(touch.x - point.clientX) && canFlip(dy > 0, touch.scroll) ? dy : 0;
  }
  window.addEventListener("touchmove", (e) => {
    if (e.cancelable && e.touches.length === 1 && swipe(e.touches[0])) e.preventDefault();
  }, { passive: false });
  window.addEventListener("touchend", (e) => {
    const dy = swipe(e.changedTouches[0]);
    if (Math.abs(dy) >= 30) flip(dy > 0 ? 1 : 0);
    touch = null;
  }, { passive: true });
  window.addEventListener("touchcancel", () => { touch = null; });

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    touch = null;
    wheel = 0;
    height = hero.offsetHeight;
    syncChrome();
  }
  window.addEventListener("resize", () => {
    if (height === hero.offsetHeight) return;
    if (frame || Math.abs(window.scrollY - height) <= 2) {
      window.scrollTo(0, frame ? destination * hero.offsetHeight : hero.offsetHeight);
    }
    reset();
  });
  document.addEventListener("densitychange", reset);
  window.addEventListener("scroll", syncChrome, { passive: true });
  window.addEventListener("pageshow", syncChrome);
  syncChrome();
}

async function init() {
  initCoverScroll();
  initChrome();
  // 数据到达前先给骨架屏，避免白屏
  const directory = $("#directory-sites");
  directory.innerHTML = skeletonGrid(6);

  let data;
  try {
    [data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    directory.innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  document.title = `${data.title} · 资源导航`;
  $("#site-title").textContent = data.title;
  $("#site-subtitle").textContent = data.subtitle || "";

  const total = data.categories.reduce((n, c) => n + c.sites.length, 0);
  countUp($("#stat-cats"), data.categories.length);
  countUp($("#stat-sites"), total);

  initDirectory(data);
  renderTagCloud(data);
  renderRecent(data);
  const quick = $(".quick-links");
  if (quick.open) renderBannerBlock(data);
  else quick.addEventListener("toggle", () => renderBannerBlock(data), { once: true });
  initRecentTracking(data);

  const search = $("#search");
  const searchCover = $("#search-cover-input");

  // 封面按钮与两个输入框回车使用同一地址，保留原来的编码规则。
  function submitSearch(input) {
    const query = input.value.trim();
    if (query) location.href = "search.html?q=" + encodeURIComponent(query);
    else input.focus();
  }
  $("#search-cover").addEventListener("submit", (e) => {
    e.preventDefault();
    submitSearch(searchCover);
  });

  // 两个输入共享筛选与提交；快捷键由 initShortcuts 统一处理。
  for (const input of [search, searchCover]) {
    const other = input === search ? searchCover : search;
    input.addEventListener("input", () => {
      other.value = input.value;
      const query = input.value.trim();
      renderSearch(data, query);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        submitSearch(input);
      }
    });
  }
}

document.addEventListener("DOMContentLoaded", init);
