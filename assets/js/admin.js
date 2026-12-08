/* WEbGO — 管理台
 *
 * 依赖本地服务 scripts/serve.mjs（抓取和 AI 都需要服务端，浏览器做不了）。
 * 不碰 GitHub：直接写本地文件，推送由用户自己决定。
 */
import { initChrome, escapeHtml, icon } from "./core.js";

const $ = (s) => document.querySelector(s);

const API = ""; // 同源，由 serve.mjs 提供

let CATEGORIES = [];
let LAST_META = null;

/* ============================================================
   接口
   ============================================================ */

async function apiFetch(path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`服务返回了非 JSON 内容（HTTP ${res.status}）`);
  }
  if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
  return json;
}

/* ============================================================
   分析
   ============================================================ */

function fillForm(entry, meta) {
  $("#f-name").value = entry.name || "";
  $("#f-url").value = entry.url || "";
  $("#f-desc").value = entry.desc || "";
  $("#f-why").value = entry.why || "";
  $("#f-tags").value = Array.isArray(entry.tags) ? entry.tags.join(", ") : "";
  $("#f-pop").value = entry.popularity ?? 80;

  const cat =
    CATEGORIES.find((c) => c.id === entry.category) ||
    CATEGORIES.find((c) => c.name === entry.category) ||
    CATEGORIES[0];
  $("#f-category").value = cat ? cat.id : "";
  $("#preview-cat").textContent = meta?.host || "";
}

function readForm() {
  return {
    name: $("#f-name").value.trim(),
    url: $("#f-url").value.trim(),
    desc: $("#f-desc").value.trim(),
    why: $("#f-why").value.trim(),
    tags: $("#f-tags").value.split(",").map((s) => s.trim()).filter(Boolean),
    category: $("#f-category").value,
    popularity: Number($("#f-pop").value) || 70,
    iconCandidates: LAST_META?.iconCandidates || [],
  };
}

async function analyze() {
  const url = $("#new-url").value.trim();
  const msg = $("#analyze-msg");

  if (!url) {
    $("#new-url").focus();
    msg.textContent = "请先填网址";
    return;
  }

  const btn = $("#btn-analyze");
  btn.disabled = true;
  msg.innerHTML = `<span class="spinner"></span> 正在抓取页面并调用 AI…（约 3-10 秒）`;

  try {
    const r = await apiFetch("/api/analyze", {
      method: "POST",
      body: JSON.stringify({ url }),
    });

    LAST_META = r.meta;
    fillForm(r.entry, r.meta);

    // 显示图标预检结果
    const box = $("#icon-status");
    if (r.icon?.ok) {
      box.className = "icon-status ok";
      box.innerHTML = `<strong>图标已抓到</strong>
        <span>${r.icon.width}×${r.icon.height} ${r.icon.ext.toUpperCase()} · ${(r.icon.bytes / 1024).toFixed(1)}KB</span>`;
    } else {
      box.className = "icon-status warn";
      box.innerHTML = `<strong>没有图标</strong>
        <span>${escapeHtml(r.icon?.reason || "未知原因")}，发布后会显示首字母色块</span>`;
    }
    box.hidden = false;

    $("#step-preview").hidden = false;
    msg.textContent = "";
    $("#step-preview").scrollIntoView({ behavior: "smooth", block: "center" });
    $("#commit-msg").textContent = "";
  } catch (e) {
    msg.textContent = "分析失败：" + e.message;
  } finally {
    btn.disabled = false;
  }
}

/* ============================================================
   写入
   ============================================================ */

async function commit() {
  const f = readForm();
  const msg = $("#commit-msg");

  if (!f.name || !f.url || !f.desc) {
    msg.textContent = "名称、网址、描述都是必填";
    return;
  }

  const btn = $("#btn-commit");
  btn.disabled = true;
  msg.innerHTML = `<span class="spinner"></span> 写入中，正在下载图标…`;

  try {
    const r = await apiFetch("/api/commit", {
      method: "POST",
      body: JSON.stringify({ entry: f }),
    });

    msg.innerHTML = `已写入「${escapeHtml(r.id)}」，分类 ${escapeHtml(r.category)}，清单共 ${r.total} 个。${
      r.icon ? "图标已下载。" : "图标没抓到，前端会用首字母色块。"
    }`;
    $("#step-preview").hidden = true;
    $("#new-url").value = "";
    $("#analyze-msg").textContent = "";
    await loadList();
  } catch (e) {
    msg.textContent = "写入失败：" + e.message;
  } finally {
    btn.disabled = false;
  }
}

/* ============================================================
   列表
   ============================================================ */

let LIST = [];

function renderList(filter = "") {
  const q = filter.toLowerCase();
  const onlyMissing = $("#only-missing")?.checked;
  const rows = LIST.filter((s) => {
    if (onlyMissing && s.icon) return false;
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      s.url.toLowerCase().includes(q) ||
      (s.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  });

  // 统计缺图标的条目
  const missing = LIST.filter((x) => !x.icon);
  $("#list-count").innerHTML =
    `${rows.length} / ${LIST.length}` +
    (missing.length
      ? ` · <span class="icon-warn">${missing.length} 个缺图标</span>`
      : "");

  $("#list-rows").innerHTML = rows
    .map((s) => {
      const hasIcon = Boolean(s.icon);
      return `
      <div class="admin-list-row${hasIcon ? "" : " no-icon"}">
        <span class="card-avatar" title="${hasIcon ? escapeHtml(s.icon) : "没有图标"}">
          ${hasIcon
            ? `<img class="favicon" src="${escapeHtml(s.icon)}" alt="" loading="lazy"
                    onerror="this.parentElement.innerHTML='<span class=\'favicon-fallback broken\'>!</span>'">`
            : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`}
        </span>
        <span class="admin-list-text">
          <strong>${escapeHtml(s.name)}</strong>
          <em>${escapeHtml(s.desc || "")}</em>
        </span>
        ${hasIcon ? "" : `<span class="no-icon-badge" title="没有图标文件">缺图标</span>`}
        <span class="admin-list-cat">${escapeHtml(s.catName)}</span>
        <button class="admin-del" type="button" data-del="${escapeHtml(s.id)}"
                title="删除 ${escapeHtml(s.name)}">${icon("x")}</button>
      </div>`;
    })
    .join("");
}

async function loadList() {
  const r = await apiFetch("/api/sites");
  LIST = r.sites;
  CATEGORIES = r.categories;
  renderList($("#list-filter").value);
}

async function del(id) {
  const site = LIST.find((s) => s.id === id);
  if (!site) return;
  if (!confirm(`确定删除「${site.name}」？\n\n只删本地文件，还没推送。`)) return;

  try {
    await apiFetch("/api/sites/" + encodeURIComponent(id), { method: "DELETE" });
    await loadList();
  } catch (e) {
    alert("删除失败：" + e.message);
  }
}

/* ============================================================
   初始化
   ============================================================ */

async function init() {
  initChrome();

  // 探测本地服务
  let ok = false;
  try {
    const r = await fetch("/api/sites", { method: "GET" });
    ok = r.ok;
  } catch {
    ok = false;
  }

  if (!ok) {
    $("#offline").hidden = false;
    return;
  }

  $("#app").hidden = false;

  try {
    await loadList();
  } catch (e) {
    $("#analyze-msg").textContent = "读取清单失败：" + e.message;
    return;
  }

  // 分类下拉
  $("#f-category").innerHTML = CATEGORIES.map(
    (c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`
  ).join("");

  /* ---- 事件 ---- */

  $("#btn-analyze").addEventListener("click", analyze);

  $("#new-url").addEventListener("keydown", (e) => {
    if (e.key === "Enter") analyze();
  });

  $("#btn-commit").addEventListener("click", commit);

  $("#btn-retry").addEventListener("click", () => {
    $("#step-preview").hidden = true;
    analyze();
  });

  $("#btn-cancel").addEventListener("click", () => {
    $("#step-preview").hidden = true;
    $("#commit-msg").textContent = "";
  });

  $("#list-filter").addEventListener("input", (e) => renderList(e.target.value));
  $("#only-missing").addEventListener("change", () => renderList($("#list-filter").value));

  $("#list-rows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-del]");
    if (btn) del(btn.dataset.del);
  });
}

document.addEventListener("DOMContentLoaded", init);
