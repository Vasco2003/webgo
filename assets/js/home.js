/* WEbGO — 首页：精选 + 分类概览 + 分类预览 + 全局搜索 */
import {
  loadData, loadIcons, setIconMap, siteGrid, siteCard, matchSite,
  allSites, tagIndex, initChrome, escapeHtml, icon, countUp, skeletonGrid,
  keyOf, hostOf, getRecents, recordRecent, siteIndex, stars, loadBanners,
} from "./core.js";
import { createBanner, renderBanner } from "./banner.js";

const PREVIEW = 4; // 每个分类预览几个
const TOP_TAGS = 14; // 标签云显示几个
const HOT_WORDS = 7; // 右侧搜索联想的热门词
const RAIL_HITS = 4; // 输入时显示几条匹配
const RAIL_RECENT = 4; // 最近浏览保留几条

// 右侧「热门速览」按热度取前几个：桌面最右留白多，多给两条
const railHotCount = () => (matchMedia("(min-width: 1081px)").matches ? 5 : 3);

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

/* ---------- 右侧快捷栏 ---------- */

const detailHref = (site) => `site.html?id=${encodeURIComponent(keyOf(site))}`;

function railRow(site, label, isHtml = false) {
  const tail = isHtml ? label : escapeHtml(label);
  return `<li><a href="${detailHref(site)}"><span class="rail-name">${escapeHtml(site.name)}</span><span class="rail-tag">${tail}</span></a></li>`;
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
function renderHot(data) {
  const top = [...allSites(data)]
    .sort((a, b) => (b.popularity || 0) - (a.popularity || 0))
    .slice(0, railHotCount());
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

/** 搜索联想：没输入时给热门词，输入后就地列出匹配 */
function initRailSuggest(data) {
  const block = $("#rail-suggest");
  const chips = $("#rail-chips");
  const hits = $("#rail-hits");
  const meta = $("#rail-suggest-meta");
  if (!block || !chips || !hits) return;

  const words = tagIndex(data).slice(0, HOT_WORDS).map((t) => t.tag);
  chips.innerHTML = words
    .map((w) => `<button type="button" data-word="${escapeHtml(w)}">#${escapeHtml(w)}</button>`)
    .join("");
  block.hidden = words.length === 0;

  chips.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-word]");
    if (!btn) return;
    location.href = `tags.html?tag=${encodeURIComponent(btn.dataset.word)}`;
  });

  return function update(query) {
    if (!block.hidden && !query) {
      chips.hidden = false;
      hits.hidden = true;
      if (meta) meta.textContent = "热门";
      return;
    }
    const found = allSites(data).filter((s) => matchSite(s, query)).slice(0, RAIL_HITS);
    chips.hidden = true;
    hits.hidden = false;
    if (meta) meta.textContent = found.length ? `${found.length} 条` : "无匹配";
    hits.innerHTML = found.length
      ? found.map((s) => railRow(s, s.category ? s.category.name : "")).join("")
      : `<li><a href="search.html?q=${encodeURIComponent(query)}"><span class="rail-name">到搜索页看全部</span><span class="rail-tag">回车</span></a></li>`;
  };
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

/* ============================================================
   全屏封面滚动控制
   ============================================================

   为什么不直接给 height 加 transition：
     height 动画会触发重排，滚动时逐帧改会掉帧。
   所以每帧只改 CSS 变量 --hp（0→1），视觉变化全走 transform/opacity，
   由 GPU 合成，滚动条怎么甩都跟得上。
   ============================================================ */

function initCoverScroll() {
  const hero = document.getElementById("hero");
  if (!hero) return;

  hero.classList.add("cover");

  const root = document.documentElement;
  const topbarSearch = document.getElementById("topbar-search");
  const compactInput = document.getElementById("search-compact");

  // 收缩完成的滚动距离：一个视口高度就够（封面正好滚出屏幕）
  const range = () => Math.max(320, window.innerHeight * 0.9);

  let ticking = false;
  let lastP = -1;
  let rafId = 0;

  const apply = () => {
    ticking = false;

    // 用 hero 相对视口的位置算，而不是 scrollY
    // 这样即使页面有其他滚动容器也不会错
    const rect = hero.getBoundingClientRect();
    const vh = window.innerHeight;
    // hero 顶部滚出多少 => 进度
    const scrolled = Math.max(0, -rect.top);
    const p = Math.min(1, scrolled / range());

    const rounded = Math.round(p * 200) / 200; // 0.005 精度足够，减少写入
    if (rounded === lastP) return;
    lastP = rounded;

    root.style.setProperty("--hp", String(rounded));

    if (topbarSearch) {
      const show = rounded > 0.6;
      if (show && topbarSearch.hidden) {
        topbarSearch.hidden = false;
        requestAnimationFrame(() => topbarSearch.classList.add("visible"));
      } else if (!show && !topbarSearch.hidden) {
        topbarSearch.classList.remove("visible");
        clearTimeout(topbarSearch._t);
        topbarSearch._t = setTimeout(() => {
          if (!topbarSearch.classList.contains("visible")) topbarSearch.hidden = true;
        }, 220);
      }
    }
  };

  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    rafId = requestAnimationFrame(apply);
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  apply();

  // 顶栏搜索同步到主搜索
  if (compactInput) {
    compactInput.addEventListener("input", (e) => {
      const main = document.getElementById("search");
      if (main) {
        main.value = e.target.value;
        main.dispatchEvent(new Event("input", { bubbles: true }));
      }
    });
  }

  // 卡片首次进入视口时浮现
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("rise-target");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -6% 0px", threshold: 0.01 }
  );

  requestAnimationFrame(() => {
    document
      .querySelectorAll(".cat-grid > .cat-card, .block-head, #sections > .category")
      .forEach((el) => io.observe(el));
  });
}

async function init() {
  initCoverScroll();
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

  renderBannerBlock(data);
  renderFeatured(data);
  renderCategoryCards(data);
  renderTagCloud(data);
  renderSections(data);
  renderRecent(data);
  renderHot(data);
  const updateRail = initRailSuggest(data);
  initRecentTracking(data);
  // 宽度变化改变速览条数，重排一次即可（不需要重建整页）
  matchMedia("(min-width: 1081px)").addEventListener("change", () => renderHot(data));

  const search = $("#search");
  search.addEventListener("input", (e) => {
    const query = e.target.value.trim();
    renderSearch(data, query);
    if (updateRail) updateRail(query);
  });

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
      if (updateRail) updateRail("");
    }
  });
}

document.addEventListener("DOMContentLoaded", init);
