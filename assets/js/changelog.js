/* WEbGO — 最近更新：changelog.html，按 addedAt 倒序排列 */
import {
  loadData, loadIcons, setIconMap, initChrome, escapeHtml,
  icon, iconFile, keyOf, allSites,
} from "./core.js";

const $ = (s) => document.querySelector(s);

const WEEK = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function weekOf(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const day = d.getDay();
  // 归到周一
  const diff = (day + 6) % 7;
  const monday = new Date(d);
  monday.setDate(d.getDate() - diff);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = (x) => `${x.getMonth() + 1}月${x.getDate()}日`;
  return { key: monday.toISOString().slice(0, 10), label: `${fmt(monday)} – ${fmt(sunday)}` };
}

function render(data) {
  const sites = allSites(data).filter((s) => s.addedAt);

  // 按日期分组，日期倒序
  const byDate = new Map();
  for (const s of sites) {
    if (!byDate.has(s.addedAt)) byDate.set(s.addedAt, []);
    byDate.get(s.addedAt).push(s);
  }
  const dates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));

  // 再按周分组
  const byWeek = new Map();
  for (const d of dates) {
    const w = weekOf(d);
    if (!byWeek.has(w.key)) byWeek.set(w.key, { label: w.label, days: [] });
    byWeek.get(w.key).days.push(d);
  }

  $("#stat").textContent = `共 ${sites.length} 个资源，来自 ${dates.length} 个收录日`;

  $("#timeline").innerHTML = [...byWeek.entries()]
    .map(
      ([, w]) => `
      <section class="log-week">
        <h2 class="log-week-title">${escapeHtml(w.label)}</h2>
        ${w.days
          .map((d) => {
            const list = byDate.get(d);
            const dt = new Date(d + "T00:00:00");
            return `
            <div class="log-day">
              <div class="log-date">
                <strong>${dt.getMonth() + 1}/${dt.getDate()}</strong>
                <span>${WEEK[dt.getDay()]} · ${list.length} 个</span>
              </div>
              <div class="log-items">
                ${list
                  .map(
                    (s) => `
                  <a class="log-item" href="site.html?id=${encodeURIComponent(keyOf(s))}">
                    <span class="card-avatar">
                      ${iconFile(s)
                        ? `<img class="favicon" src="${escapeHtml(iconFile(s))}" alt="" loading="lazy">`
                        : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`}
                    </span>
                    <span class="log-item-text">
                      <strong>${escapeHtml(s.name)}</strong>
                      <em>${escapeHtml(s.desc || "")}</em>
                    </span>
                    <span class="log-item-cat">${icon(s.category.icon || "layers")}${escapeHtml(s.category.name)}</span>
                  </a>`
                  )
                  .join("")}
              </div>
            </div>`;
          })
          .join("")}
      </section>`
    )
    .join("");
}

async function init() {
  initChrome();

  let data;
  try {
    [data] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    $("#timeline").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }
  render(data);
}

document.addEventListener("DOMContentLoaded", init);
