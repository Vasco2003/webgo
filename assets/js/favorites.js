/* WEbGO — 收藏页：favorites.html */
import {
  loadData, siteGrid, allSites, keyOf, initChrome, escapeHtml,
} from "./core.js";

const $ = (s) => document.querySelector(s);

async function init() {
  initChrome();

  let data;
  try {
    data = await loadData();
  } catch (e) {
    $("#list").innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
    return;
  }

  const draw = () => {
    let favs;
    try { favs = JSON.parse(localStorage.getItem("webgo-favs") || "[]"); }
    catch { favs = []; }

    const picked = allSites(data).filter((s) => favs.includes(keyOf(s)));
    $("#count").textContent = picked.length ? `${picked.length} 个收藏` : "";
    $("#list").innerHTML = siteGrid(picked);
    $("#empty").hidden = picked.length > 0;
  };

  draw();

  // 取消收藏后实时刷新
  document.addEventListener("webgo-favs-change", draw);
}

document.addEventListener("DOMContentLoaded", init);
