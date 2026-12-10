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

/* ============================================================
   封面 ↔ 内容 整屏翻页
   ------------------------------------------------------------
   交互模型：不是「滚动跟手」，是「翻页」。

   滚轮 / 触控 / 方向键 一次操作 = 触发一次翻页，
   用 620ms 缓动动画直接把视图送到目标屏，中间不停留。
   动画期间锁住输入，避免连击导致中途卡在过渡态。

   两屏：
     page 0 = 封面（固定铺满，见 CSS .hero.cover）
     page 1 = 内容屏（从封面下方开始）
   ============================================================ */

function initCoverScroll() {
  const hero = document.getElementById("hero");
  const screen2 = document.getElementById("screen-2");
  const search = document.getElementById("floating-search");
  const brand = document.querySelector(".topbar .brand");
  const shroud = document.getElementById("search-shroud");
  const root = document.documentElement;
  if (!hero || !screen2) return;

  if (brand) brand.style.opacity = "1";

  /* ---------------- 翻页 ---------------- */

  let page = 0;          // 0 = 封面，1 = 内容
  let animating = false;

  const pageY = (i) => (i === 0 ? 0 : hero.offsetHeight);

  const easeInOutCubic = (t) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const DURATION = 620;

  const goTo = (target) => {
    if (animating) return;
    if (target === page) return;
    animating = true;
    page = target;

    const from = window.scrollY;
    const to = pageY(target);
    const dist = to - from;
    if (Math.abs(dist) < 1) {
      animating = false;
      syncChrome(target);
      return;
    }

    const t0 = performance.now();

    const step = (now) => {
      const p = Math.min(1, (now - t0) / DURATION);
      // 用 scrollTo 直接落位：不做任何 CSS 过渡，避免和滚动抢帧
      window.scrollTo(0, from + dist * easeInOutCubic(p));
      if (p < 1) {
        requestAnimationFrame(step);
      } else {
        window.scrollTo(0, to);
        animating = false;
        syncChrome(target);
      }
    };
    requestAnimationFrame(step);
  };

  /* 翻页落定后同步界面：搜索栏位置 / 衬条 / 封面淡出 */
  const syncChrome = (target) => {
    const onContent = target === 1;
    root.style.setProperty("--hp", onContent ? "1" : "0");
    if (search) {
      const startPx = root.style.getPropertyValue("--search-start").trim() || "50vh";
      search.style.transform = onContent
        ? "translateX(-50%) translateY(76px)"
        : `translateX(-50%) translateY(${startPx})`;
      search.style.width = onContent ? "440px" : "min(520px, calc(100vw - 2rem))";
    }
    if (shroud) shroud.classList.toggle("on", onContent);
    if (screen2) screen2.style.paddingTop = onContent ? "140px" : "";
  };

  /* 用户手动滚动（拖滚动条 / 键盘 / 惯性）后，把状态对齐到实际位置 */
  let idleTimer = 0;
  const realign = () => {
    if (animating) return;
    const h = hero.offsetHeight;
    const y = window.scrollY;
    // 过半就认为应该归到第二屏
    const want = y > h / 2 ? 1 : 0;
    if (want !== page) {
      page = want;
      syncChrome(page);
    }
  };

  /* ---------------- 输入拦截 ---------------- */

  /* 滚轮累积量。
     鼠标一格通常是 100 左右，触控板一次只有 1~4px 且连续触发很多次。
     所以不能只看单次 deltaY 就做阈值判断 —— 那样触控板永远触发不了。
     这里做累积：同一方向的位移攒够 24px 就翻页，反向立刻清零。 */
  const WHEEL_TRIGGER = 24;
  let wheelAcc = 0;
  let wheelResetTimer = 0;

  const onWheel = (e) => {
    if (animating) {
      // 动画中吃掉所有滚轮，防止连击把目标搞乱
      e.preventDefault();
      return;
    }

    /* 用真实滚动位置判断，不要用 page 变量。
       page 只是个状态标记，用户拖滚动条时它可能和实际位置不同步。
       位置判断才永远准确：
         y < 屏高一半        → 还在封面
         y ≈ 屏高            → 内容屏顶部
         y > 屏高            → 内容屏内部 */
    const y = window.scrollY;
    const H = hero.offsetHeight;

    const inCover = y < H * 0.5;              // 封面（含过渡区上半）
    const atContentTop = y <= H + 2;          // 内容屏顶部或以上
    const canFlipDown = inCover;
    const canFlipUp = !inCover && atContentTop;

    if (!canFlipDown && !canFlipUp) {
      wheelAcc = 0;
      return;   // 不拦截，交给浏览器正常滚动
    }

    // 方向反转就重置累积
    if ((e.deltaY > 0 && wheelAcc < 0) || (e.deltaY < 0 && wheelAcc > 0)) wheelAcc = 0;
    wheelAcc += e.deltaY;

    clearTimeout(wheelResetTimer);
    wheelResetTimer = setTimeout(() => { wheelAcc = 0; }, 140);

    /* 先判断「这个方向到底会不会翻页」，再决定要不要拦。
       之前的顺序反了：先 preventDefault 再判断方向，
       导致内容屏顶部向下滚（本该正常浏览）也被吃掉，页面卡死。 */
    const willFlipDown = e.deltaY > 0 && canFlipDown;
    const willFlipUp = e.deltaY < 0 && canFlipUp;

    if (!willFlipDown && !willFlipUp) {
      wheelAcc = 0;
      return;             // 放行，正常滚动
    }

    if (Math.abs(wheelAcc) >= WHEEL_TRIGGER) {
      e.preventDefault();
      wheelAcc = 0;
      goTo(willFlipDown ? 1 : 0);
      return;
    }

    // 还没攒够：压住原生滚动，避免「先滚一点再翻」的中间态
    e.preventDefault();
  };

  const KEYS_DOWN = ["ArrowDown", "PageDown", " "];
  const KEYS_UP = ["ArrowUp", "PageUp"];

  const onKey = (e) => {
    // 输入框里不劫持
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea") return;

    if (KEYS_DOWN.includes(e.key)) {
      if (page === 0) { e.preventDefault(); goTo(1); }
    } else if (KEYS_UP.includes(e.key)) {
      if (page === 1 && window.scrollY <= hero.offsetHeight + 2) {
        e.preventDefault(); goTo(0);
      }
    }
  };

  /* 触摸：轻扫即翻屏 */
  let touchStartY = 0;
  const onTouchStart = (e) => { touchStartY = e.touches[0].clientY; };
  const onTouchEnd = (e) => {
    if (animating) return;
    const dy = touchStartY - e.changedTouches[0].clientY;
    if (Math.abs(dy) < 30) return;
    if (dy > 0 && page === 0) goTo(1);
    else if (dy < 0 && page === 1 && window.scrollY <= hero.offsetHeight + 2) goTo(0);
  };

  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKey);
  window.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("touchend", onTouchEnd, { passive: true });

  window.addEventListener("scroll", () => {
    if (animating) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(realign, 90);
  }, { passive: true });

  /* 初始：算好搜索栏在封面里的静止位置（对准占位槽） */
  const slot = document.querySelector(".hero-search-slot");
  const layoutTop = (el) => {
    let y = 0, node = el;
    while (node) { y += node.offsetTop || 0; node = node.offsetParent; }
    return y;
  };
  const setStartVar = () => {
    if (!slot) return;
    const sh = parseInt(getComputedStyle(slot).height, 10) || 52;
    const h = parseInt(getComputedStyle(search).height, 10) || 52;
    const top = layoutTop(slot) + sh / 2 - h / 2;
    root.style.setProperty("--search-start", top + "px");
  };
  setStartVar();
  window.addEventListener("resize", () => { setStartVar(); syncChrome(page); }, { passive: true });

  syncChrome(0);

  /* ---------------- 卡片浮现 ---------------- */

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
