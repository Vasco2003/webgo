/* WEbGO — 标签页：tags.html （标签云） / tags.html?tag=xxx（按标签筛选） */
import {
  loadData, loadIcons, setIconMap, siteGrid, matchSite, allSites,
  tagIndex, initChrome, escapeHtml,
} from "./core.js";

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);

let DATA = null;
let activeTag = qs.get("tag") || "";

function renderCloud() {
  const tags = tagIndex(DATA);
  $("#cloud").innerHTML = tags
    .map(
      (t) =>
        `<a class="tag-pill${t.tag === activeTag ? " active" : ""}"
            href="tags.html?tag=${encodeURIComponent(t.tag)}">
           #${escapeHtml(t.tag)}<span class="tag-n">${t.count}</span>
         </a>`
    )
    .join("");
}

function renderList(query = "") {
  const head = $("#tag-head");
  const list = $("#tag-list");
  const empty = $("#empty");

  if (!activeTag) {
    head.hidden = true;
    list.innerHTML = "";
    empty.hidden = true;
    document.title = `标签 · ${DATA.title}`;
    return;
  }

  const sites = allSites(DATA).filter(
    (s) => (s.tags || []).includes(activeTag) && matchSite(s, query)
  );

  head.hidden = false;
  head.innerHTML = `
    <h1>#${escapeHtml(activeTag)}</h1>
    <p class="page-count">${sites.length} 个资源 ·
      <a href="tags.html">清除筛选</a></p>`;
  document.title = `#${activeTag} · ${DATA.title}`;
  list.innerHTML = siteGrid(sites, { query });
  empty.hidden = sites.length > 0;
}

async function init() {
  initChrome();

  try {
    [DATA] = await Promise.all([loadData(), loadIcons().then(setIconMap)]);
  } catch (e) {
    $("#cloud").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  renderCloud();
  renderList();

  const search = $("#search");
  search.addEventListener("input", (e) => renderList(e.target.value.trim()));
  if (!activeTag) {
    search.hidden = true;
  } else {
    search.placeholder = `在 #${activeTag} 中搜索…`;
  }
}

document.addEventListener("DOMContentLoaded", init);
