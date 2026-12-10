/* WEbGO — 排行榜：ranking.html，按 popularity 排序
 * 说明：popularity 是「收录时人工评定的推荐度」，不是真实点击量（纯静态没有后端统计）。
 * 展示时换算成 1-5 星，录入仍然填 0-100。
 */
import {
  loadData, loadIcons, setIconMap, initChrome, escapeHtml,
  icon, iconFile, keyOf, allSites, stars, starCount,
} from "./core.js";

const $ = (s) => document.querySelector(s);

function bar(value, max) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return `<span class="rank-bar"><span style="width:${pct}%"></span></span>`;
}

function render(data) {
  const sites = allSites(data)
    .filter((s) => typeof s.popularity === "number")
    .sort((a, b) => b.popularity - a.popularity);

  const max = sites[0]?.popularity || 100;

  // 总榜
  $("#overall").innerHTML = sites
    .slice(0, 10)
    .map(
      (s, i) => `
      <div class="rank-row${i < 3 ? " top" + (i + 1) : ""}">
        <span class="rank-no">${String(i + 1).padStart(2, "0")}</span>
        <a class="rank-main" href="site.html?id=${encodeURIComponent(keyOf(s))}">
          <span class="card-avatar">
            ${iconFile(s)
              ? `<img class="favicon" src="${escapeHtml(iconFile(s))}" alt="" loading="lazy">`
              : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`}
          </span>
          <span class="rank-text">
            <strong>${escapeHtml(s.name)}</strong>
            <em>${escapeHtml(s.desc || "")}</em>
          </span>
        </a>
        <span class="rank-cat">${icon(s.category.icon || "layers")}${escapeHtml(s.category.name)}</span>
        <span class="rank-score">${stars(s.popularity, { label: true })}</span>
        ${bar(s.popularity, max)}
      </div>`
    )
    .join("");

  // 分类榜
  $("#by-cat").innerHTML = data.categories
    .map((c) => {
      const list = c.sites
        .filter((s) => typeof s.popularity === "number")
        .sort((a, b) => b.popularity - a.popularity)
        .slice(0, 5);
      if (!list.length) return "";
      return `
        <div class="rank-col">
          <h3>${icon(c.icon || "layers")}${escapeHtml(c.name)}</h3>
          <ol class="rank-list">
            ${list
              .map(
                (s, i) => `
              <li>
                <a href="site.html?id=${encodeURIComponent(keyOf(s))}">
                  <span class="rank-list-no">${i + 1}</span>
                  <span class="rank-list-name">${escapeHtml(s.name)}</span>
                  <span class="rank-list-score">${stars(s.popularity)}</span>
                </a>
              </li>`
              )
              .join("")}
          </ol>
        </div>`;
    })
    .join("");

  const perfect = sites.filter((s) => starCount(s.popularity) === 5).length;
  $("#stat").textContent = `${sites.length} 个资源参与排序 · ${perfect} 个五星`;
}

async function init() {
  initChrome();

  let data;
  try {
    [data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    $("#overall").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }
  render(data);
}

document.addEventListener("DOMContentLoaded", init);
