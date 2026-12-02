/* WEbGO — 纯静态资源导航站
 * 数据源: data/sites.json（改这一个文件即可增删资源，无需构建）
 */
(() => {
  const state = { data: null, activeCat: "all", query: "" };

  const $ = (sel) => document.querySelector(sel);
  const appEl = $("#app");
  const filtersEl = $("#filters");
  const searchEl = $("#search");
  const emptyEl = $("#empty");

  const hostOf = (url) => {
    try { return new URL(url).hostname.replace(/^www\./, ""); }
    catch { return url; }
  };

  const faviconOf = (url) =>
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostOf(url))}&sz=64`;

  function renderFilters() {
    const cats = [{ id: "all", name: "全部", icon: "✨" }, ...state.data.categories];
    filtersEl.innerHTML = "";
    cats.forEach((cat) => {
      const btn = document.createElement("button");
      btn.className = "chip" + (state.activeCat === cat.id ? " active" : "");
      btn.textContent = `${cat.icon || ""} ${cat.name}`.trim();
      btn.dataset.id = cat.id;
      btn.addEventListener("click", () => {
        state.activeCat = cat.id;
        renderFilters();
        render();
      });
      filtersEl.appendChild(btn);
    });
  }

  function matches(site) {
    if (!state.query) return true;
    const q = state.query.toLowerCase();
    return (
      site.name.toLowerCase().includes(q) ||
      (site.desc || "").toLowerCase().includes(q) ||
      site.url.toLowerCase().includes(q)
    );
  }

  function render() {
    appEl.innerHTML = "";
    let total = 0;

    state.data.categories.forEach((cat) => {
      if (state.activeCat !== "all" && state.activeCat !== cat.id) return;
      const sites = cat.sites.filter(matches);
      if (!sites.length) return;
      total += sites.length;

      const section = document.createElement("section");
      section.className = "category";

      const head = document.createElement("div");
      head.className = "category-head";
      head.innerHTML = `
        <span class="icon">${cat.icon || "📁"}</span>
        <h2>${cat.name}</h2>
        <span class="count">${sites.length} 个</span>`;
      section.appendChild(head);

      const grid = document.createElement("div");
      grid.className = "grid";
      sites.forEach((site) => {
        const a = document.createElement("a");
        a.className = "card";
        a.href = site.url;
        a.target = "_blank";
        a.rel = "noopener";
        a.innerHTML = `
          <div class="name">
            <img class="favicon" src="${faviconOf(site.url)}" alt="" loading="lazy"
                 onerror="this.style.display='none'"/>
            <span>${site.name}</span>
          </div>
          <div class="desc">${site.desc || ""}</div>
          <div class="host">${hostOf(site.url)}</div>`;
        grid.appendChild(a);
      });
      section.appendChild(grid);
      appEl.appendChild(section);
    });

    emptyEl.hidden = total > 0;
  }

  async function init() {
    try {
      const res = await fetch("data/sites.json", { cache: "no-cache" });
      state.data = await res.json();
    } catch (e) {
      appEl.innerHTML = `<p class="empty">加载数据失败：${e.message}</p>`;
      return;
    }
    document.title = state.data.title || document.title;
    $("#site-title").textContent = state.data.title || "WEbGO";
    $("#site-subtitle").textContent = state.data.subtitle || "";
    $("#year").textContent = new Date().getFullYear();

    renderFilters();
    render();

    searchEl.addEventListener("input", (e) => {
      state.query = e.target.value.trim();
      render();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
