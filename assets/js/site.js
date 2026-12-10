/* WEbGO — 详情页：site.html?id=xxx */
import {
  loadData, loadIcons, setIconMap, loadCollections, initChrome, escapeHtml,
  icon, iconFile, siteIndex, keyOf, relatedSites, collectionsOf,
  isFav, toggleFav, onFavChange, hostOf, toast, recordRecent, stars,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

function avatarBig(site) {
  const file = iconFile(site);
  const initial = (site.name || "?").trim().charAt(0).toUpperCase();
  if (!file) return `<span class="favicon-fallback">${escapeHtml(initial)}</span>`;
  return `<img src="${escapeHtml(file)}" alt="" width="64" height="64"
    onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'favicon-fallback',textContent:'${escapeHtml(initial)}'}))"/>`;
}

function render(site, data, collections) {
  document.title = `${site.name} · ${data.title}`;
  $("#crumb-current").textContent = site.name;

  const key = keyOf(site);
  recordRecent(key);
  const fav = isFav(site);
  const tags = (site.tags || [])
    .map(
      (t) =>
        `<a class="tag-link" href="tags.html?tag=${encodeURIComponent(t)}">${escapeHtml(t)}</a>`
    )
    .join("");

  const cols = collectionsOf(collections, site);
  const related = relatedSites(data, site);

  $("#detail").innerHTML = `
    <header class="detail-head">
      <div class="detail-avatar">${avatarBig(site)}</div>
      <div class="detail-title">
        <h1>${escapeHtml(site.name)}</h1>
        <p class="detail-desc">${escapeHtml(site.desc || "")}</p>
        <div class="detail-meta">
          <a class="meta-chip" href="category.html?id=${encodeURIComponent(site.category.id)}">
            ${icon(site.category.icon || "layers")}${escapeHtml(site.category.name)}
          </a>
          ${typeof site.popularity === "number"
            ? `<span class="meta-chip meta-stars">推荐度 ${stars(site.popularity)}</span>`
            : ""}
          ${site.addedAt ? `<span class="meta-chip">${icon("layers")}收录于 ${escapeHtml(site.addedAt)}</span>` : ""}
          <span class="meta-chip">${icon("external-link")}${escapeHtml(hostOf(site.url))}</span>
        </div>
      </div>
      <div class="detail-actions">
        <a class="btn btn-primary" href="${escapeHtml(site.url)}" target="_blank" rel="noopener">
          访问站点${icon("arrow-right")}
        </a>
        <button class="btn btn-ghost" type="button" data-detail-fav
                data-key="${escapeHtml(key)}" aria-pressed="${fav}">
          ${icon("star")}<span>${fav ? "已收藏" : "收藏"}</span>
        </button>
      </div>
    </header>

    ${site.why ? `
    <section class="detail-section">
      <h2>${icon("sparkles")}为什么收录</h2>
      <p class="detail-why">${escapeHtml(site.why)}</p>
    </section>` : ""}

    ${tags ? `
    <section class="detail-section">
      <h2>${icon("tag")}标签</h2>
      <div class="tag-cloud">${tags}</div>
    </section>` : ""}

    ${cols.length ? `
    <section class="detail-section">
      <h2>${icon("layers")}出现在这些专题</h2>
      <div class="col-list">
        ${cols
          .map(
            (c) => `
          <a class="col-mini" href="collections.html?id=${encodeURIComponent(c.id)}">
            <span class="col-mini-icon" style="--c:${escapeHtml(c.accent || "#0070f3")}">${icon(c.icon || "layers")}</span>
            <span class="col-mini-text"><strong>${escapeHtml(c.name)}</strong><em>${escapeHtml(c.summary)}</em></span>
          </a>`
          )
          .join("")}
      </div>
    </section>` : ""}

    <section class="detail-section">
      <h2>${icon("compass")}同类推荐</h2>
      <div class="grid">
        ${related.map((s) => `
          <a class="card" href="site.html?id=${encodeURIComponent(keyOf(s))}">
            <span class="card-link">
              <span class="card-avatar">${
                iconFile(s)
                  ? `<img class="favicon" src="${escapeHtml(iconFile(s))}" alt="" loading="lazy">`
                  : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`
              }</span>
              <span class="card-body">
                <span class="name">${escapeHtml(s.name)}</span>
                <span class="desc">${escapeHtml(s.desc || "")}</span>
              </span>
            </span>
          </a>`).join("")}
      </div>
      <a class="more" href="category.html?id=${encodeURIComponent(site.category.id)}">
        查看${escapeHtml(site.category.name)}全部 ${site.category.sites.length} 个${icon("arrow-right")}
      </a>
    </section>
  `;

  // 收藏按钮
  const btn = $("[data-detail-fav]");
  btn.addEventListener("click", () => {
    const now = toggleFav(site);
    btn.setAttribute("aria-pressed", String(now));
    btn.querySelector("span").textContent = now ? "已收藏" : "收藏";
    toast(now ? "已加入收藏" : "已取消收藏");
  });
  onFavChange(() => {
    const now = isFav(site);
    btn.setAttribute("aria-pressed", String(now));
    btn.querySelector("span").textContent = now ? "已收藏" : "收藏";
  });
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
    $("#detail").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  const idx = siteIndex(data);
  const site = idx.get(qs.get("id"));

  if (!site) {
    $("#detail").innerHTML = `
      <div class="notfound">
        <h1>没找到这个资源</h1>
        <p>可能链接拼错了，或者这个条目已经下线。</p>
        <p><a class="btn btn-primary" href="index.html">回首页</a></p>
      </div>`;
    return;
  }

  document.title = `${site.name} · ${data.title}`;
  render(site, data, collections);
}

document.addEventListener("DOMContentLoaded", init);
