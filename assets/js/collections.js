/* WEbGO — 专题合集：collections.html（列表） / collections.html?id=xxx（详情） */
import {
  loadData, loadIcons, setIconMap, loadCollections, initChrome, escapeHtml,
  icon, iconFile, keyOf, siteIndex, isFav, toggleFav, onFavChange,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

/* ---------- 列表 ---------- */

function renderList(data, collections) {
  const idx = siteIndex(data);
  document.title = `专题合集 · ${data.title}`;

  $("#collection-grid").innerHTML = collections.items
    .map((c) => {
      const preview = c.sites
        .map((id) => idx.get(id))
        .filter(Boolean)
        .slice(0, 5);

      return `
        <a class="collection-card" href="collections.html?id=${encodeURIComponent(c.id)}" style="--c:${escapeHtml(c.accent || "#0070f3")}">
          <div class="collection-top">
            <span class="collection-icon">${icon(c.icon || "layers")}</span>
            <span class="collection-count">${c.sites.length} 个</span>
          </div>
          <h2>${escapeHtml(c.name)}</h2>
          <p class="collection-summary">${escapeHtml(c.summary)}</p>
          <div class="collection-preview">
            ${preview
              .map((s) =>
                iconFile(s)
                  ? `<img src="${escapeHtml(iconFile(s))}" alt="" loading="lazy" title="${escapeHtml(s.name)}">`
                  : `<span class="mini-fallback">${escapeHtml((s.name || "?").charAt(0))}</span>`
              )
              .join("")}
          </div>
          <span class="collection-go">查看合集${icon("arrow-right")}</span>
        </a>`;
    })
    .join("");
}

/* ---------- 详情 ---------- */

function renderOne(data, collections) {
  const c = collections.items.find((x) => x.id === qs.get("id"));
  const idx = siteIndex(data);

  if (!c) {
    $("#detail").innerHTML = `
      <div class="notfound">
        <h1>没找到这个专题</h1>
        <p><a class="btn btn-primary" href="collections.html">看全部专题</a></p>
      </div>`;
    return;
  }

  document.title = `${c.name} · ${data.title}`;
  $("#crumb-current").textContent = c.name;

  const sites = c.sites.map((id) => idx.get(id)).filter(Boolean);

  $("#detail").innerHTML = `
    <header class="col-hero" style="--c:${escapeHtml(c.accent || "#0070f3")}">
      <span class="col-hero-icon">${icon(c.icon || "layers")}</span>
      <h1>${escapeHtml(c.name)}</h1>
      <p class="col-hero-summary">${escapeHtml(c.summary)}</p>
      <p class="col-hero-count">${sites.length} 个资源</p>
    </header>

    ${c.note ? `<div class="col-note">${icon("sparkles")}<p>${escapeHtml(c.note)}</p></div>` : ""}

    <div class="col-sites">
      ${sites
        .map(
          (s, i) => `
        <div class="col-row" data-key="${escapeHtml(keyOf(s))}">
          <span class="col-rank">${String(i + 1).padStart(2, "0")}</span>
          <a class="col-row-main" href="site.html?id=${encodeURIComponent(keyOf(s))}">
            <span class="card-avatar">
              ${iconFile(s)
                ? `<img class="favicon" src="${escapeHtml(iconFile(s))}" alt="" loading="lazy">`
                : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`}
            </span>
            <span class="col-row-text">
              <strong>${escapeHtml(s.name)}</strong>
              <em>${escapeHtml(s.why || s.desc || "")}</em>
            </span>
          </a>
          <a class="col-row-ext" href="${escapeHtml(s.url)}" target="_blank" rel="noopener" title="直接打开">${icon("external-link")}</a>
          <button class="fav col-row-fav" type="button" data-fav="${escapeHtml(keyOf(s))}"
                  aria-pressed="${isFav(s)}" title="收藏">${icon("star")}</button>
        </div>`
        )
        .join("")}
    </div>

    <p class="col-footer">
      <a class="btn btn-ghost" href="collections.html">${icon("arrow-left")}全部专题</a>
    </p>
  `;
}

async function init() {
  initChrome();

  let data, collections;
  try {
    [data, collections] = await Promise.all([
      loadData(),
      loadCollections(),
      loadIcons().then(setIconMap),
    ]);
  } catch (e) {
    $("#collection-grid").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  if (qs.get("id")) {
    $("#list-view").hidden = true;
    $("#detail-view").hidden = false;
    renderOne(data, collections);
  } else {
    renderList(data, collections);
  }
}

document.addEventListener("DOMContentLoaded", init);
