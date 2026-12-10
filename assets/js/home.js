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
  const screen2 = document.getElementById("screen-2");
  const search = document.getElementById("floating-search");
  const brand = document.querySelector(".topbar .brand");
  const shroud = document.getElementById("search-shroud");
  if (!hero) return;

  /* ============================================================
     为什么这么写
     ------------------------------------------------------------
     之前的做法：每帧算一个 0→1 的进度 --hp，再让 CSS 用 --hp 插值。
     问题：--hp 的分母是「hero 高度」，但搜索栏实际要走的距离
     比 hero 高度短得多，导致搜索栏只按滚动速度的 44% 移动 ——
     这就是「跟不上下滑」的数学原因。

     现在：搜索栏的 top 直接 = 一个关于 scrollY 的一次函数。
     斜率严格 -1，滚多少它就上移多少，1:1 同步。
     ============================================================ */

  const TOPBAR = 64;        // 顶栏高度
  const GAP = 12;           // 收缩后距顶栏
  const H_START = 52;       // 初始搜索框高度
  const H_END = 46;         // 收缩后高度
  const W_START = 520;
  const W_END = 440;

  // 初始位置：对准封面里 .hero-search-slot 这个占位槽的中心
  // （之前写成「视口中线」，但标题是内容居中排的，槽位并不在正中，
  //   结果搜索栏一开始就压在 h1 上）
  /* 槽位的文档流位置。
     不能用 getBoundingClientRect() + scrollY —— 因为 .hero-copy 上有
     transform: translateY(--hp * -28vh)，封面淡出时它会跟着上移，
     测出来的起点每帧都在漂，斜率就不是 -1 了（实测会变成 1.3 倍）。
     改用 offsetTop 链：那是布局位置，完全不受 transform 影响。 */
  const slot = document.querySelector(".hero-search-slot");
  const layoutTop = (el) => {
    let y = 0, node = el;
    while (node) {
      y += node.offsetTop || 0;
      node = node.offsetParent;
    }
    return y;
  };
  const startTop = () => {
    if (!slot) return window.innerHeight / 2 - H_START / 2;
    const sh = parseInt(getComputedStyle(slot).height, 10) || H_START;
    return layoutTop(slot) + sh / 2 - H_START / 2;
  };
  const endTop = TOPBAR + GAP;  // 64 + 12 = 76

  // 搜索栏要走的总距离 = 这段距离内页面要滚动的距离
  // 关键：travel 就是它自己的位移量，所以斜率 = -1
  const travel = () => Math.max(1, startTop() - endTop);

  // 覆盖搜索栏所需的顶部留白（含间距）
  const reserve = () => endTop + H_END + 16;

  let lastY = -1;

  const apply = () => {
    const y = window.scrollY || window.pageYOffset;
    if (y === lastY) return;
    lastY = y;

    // 两个进度，各司其职：
    //   t      = 搜索栏位移进度（分母 = 它自己的位移量，所以 1:1 同步）
    //   coverP = 封面淡出进度（分母 = 整屏高，让封面随整个滚动过程渐隐）
    const t = Math.min(1, Math.max(0, y / travel()));
    const coverP = Math.min(1, Math.max(0, y / Math.max(1, hero.offsetHeight)));

    if (search) {
      // 一次函数：top = start + (end - start) * t，斜率天然 -1
      const top = startTop() + (endTop - startTop()) * t;
      const w = W_START + (W_END - W_START) * t;
      // CSS 基准是 top:0，所以 translateY 直接等于目标 top
      search.style.transform = `translateX(-50%) translateY(${top}px)`;
      search.style.width = w + "px";
    }

    // --hp 驱动封面淡出 / 滚动提示消失，用 coverP
    // --sq 驱动搜索栏，独立（目前 CSS 里搜索栏尺寸已固定，预留）
    document.documentElement.style.setProperty("--hp", String(Math.round(coverP * 300) / 300));

    if (brand) brand.style.opacity = t > 0.5 ? "1" : "0.28";

    // 搜索栏停靠后铺满宽衬条，避免长页面内容从浮框四周穿过
    if (shroud) shroud.classList.toggle("on", t >= 0.999);

    // 第二屏顶部留白随搜索栏位置实时对齐（避免遮挡）
    if (screen2) screen2.style.paddingTop = reserve() + "px";
  };

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; apply(); });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => { lastY = -1; apply(); }, { passive: true });
  apply();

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
