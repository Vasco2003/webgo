/* WEbGO — 管理台
 *
 * 依赖本地服务 scripts/serve.mjs（抓取和 AI 都需要服务端，浏览器做不了）。
 * 不碰 GitHub：直接写本地文件，推送由用户自己决定。
 */
import { initChrome, escapeHtml, icon } from "./core.js";

const $ = (s) => document.querySelector(s);

const API = ""; // 同源，由 serve.mjs 提供

let CATEGORIES = [];
let STATS = null;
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
    const model = $("#f-model")?.value || undefined;
    const r = await apiFetch("/api/analyze", {
      method: "POST",
      body: JSON.stringify({ url, model }),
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

    // 抓取被反爬拦截时给出明确提示（不是模型的问题）
    const note = $("#blocked-note");
    if (note) {
      if (r.meta?.blocked) {
        note.innerHTML = `<svg class="icon" aria-hidden="true"><use href="assets/vendor/icons.svg#i-x"></use></svg>
          <span><strong>抓取被目标站拦截</strong>：${escapeHtml(r.meta.blockedReason || "")}。
          内容只靠域名让 AI 推断，请重点核对分类和描述。换模型无效 —— 拦截发生在抓取阶段。</span>`;
        note.hidden = false;
      } else {
        note.hidden = true;
      }
    }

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
   工具
   ============================================================ */

/** 由名称/域名生成 id */
function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || ("site-" + Date.now().toString(36));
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
  msg.innerHTML = `<span class="spinner"></span> 写入中…（同时抓取图标）`;

  try {
    // 走数据库接口（会校验唯一性、外键、写审计日志，并自动导出 json）
    const r = await apiFetch("/api/sites", {
      method: "POST",
      body: JSON.stringify({
        site: {
          id: slugify(f.name || new URL(f.url).hostname),
          name: f.name,
          url: f.url,
          desc: f.desc,
          why: f.why,
          popularity: f.popularity,
          categoryId: f.category,
          tags: f.tags,
          // 带上分析阶段解析到的图标候选，避免提交时重新抓取（可能被反爬拦截）
          iconCandidates: f.iconCandidates,
        },
      }),
    });

    const total = (await apiFetch("/api/meta")).stats.sites;
    const iconNote = r.icon
      ? `<br>图标已保存（${r.icon.width}×${r.icon.height}）`
      : `<br><span style="color:#b45309">没抓到图标，前端会显示首字母色块</span>`;
    msg.innerHTML = `已写入「${escapeHtml(r.site.id)}」，分类 ${escapeHtml(r.site.category.name)}，清单共 ${total} 个。${iconNote}`;
    $("#step-preview").hidden = true;
    $("#new-url").value = "";
    $("#analyze-msg").textContent = "";
    await loadList();
    await refreshPublishState();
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
  const [sites, meta] = await Promise.all([
    apiFetch("/api/sites?limit=999"),
    apiFetch("/api/meta"),
  ]);
  LIST = sites.sites;
  STATS = meta.stats;
  // 分类从 sites 里归纳
  const seen = new Map();
  LIST.forEach((s) => seen.set(s.categoryId, s.categoryName));
  CATEGORIES = [...seen].map(([id, name]) => ({ id, name }));
  renderList($("#list-filter").value);
}

async function del(id) {
  const site = LIST.find((s) => s.id === id);
  if (!site) return;
  if (!confirm(`确定删除「${site.name}」？\n\n只删本地文件，还没推送。`)) return;

  try {
    await apiFetch("/api/sites/" + encodeURIComponent(id), { method: "DELETE" });
    await loadList();
    await refreshPublishState();
  } catch (e) {
    alert("删除失败：" + e.message);
  }
}

/* ============================================================
   发布
   ============================================================ */

async function refreshPublishState() {
  try {
    const st = await apiFetch("/api/publish-status");
    const bar = $("#publish-bar");
    const text = $("#publish-text");

    if (!st.ok) {
      bar.hidden = false;
      text.textContent = "读不到 git 状态：" + (st.error || "");
      return;
    }

    bar.hidden = false;
    if (st.dirty) {
      bar.className = "publish-bar dirty";
      text.textContent = `有 ${st.files.length} 处改动未发布`;
      $("#btn-publish").hidden = false;
    } else {
      bar.className = "publish-bar clean";
      text.textContent = "已全部发布，线上是最新的";
      $("#btn-publish").hidden = true;
    }
  } catch {
    $("#publish-bar").hidden = true;
  }
}

async function publish() {
  const btn = $("#btn-publish");
  const bar = $("#publish-bar");
  btn.disabled = true;
  bar.className = "publish-bar busy";
  $("#publish-text").textContent = "正在发布（提交 → 推送）…";

  try {
    const r = await apiFetch("/api/publish", { method: "POST", body: JSON.stringify({}) });
    if (r.ok) {
      bar.className = "publish-bar clean";
      $("#publish-text").textContent = r.pushed
        ? "已推送，约 1 分钟后线上更新"
        : "已提交，但推送失败（看终端输出）";
      btn.hidden = true;
    } else {
      bar.className = "publish-bar error";
      $("#publish-text").textContent = "发布失败：" + (r.error || "");
    }
  } catch (e) {
    bar.className = "publish-bar error";
    $("#publish-text").textContent = "发布失败：" + e.message;
  } finally {
    btn.disabled = false;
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
  $("#btn-publish").addEventListener("click", publish);
  $("#btn-check-model")?.addEventListener("click", checkModel);
  initModels();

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

  await refreshPublishState();
}

document.addEventListener("DOMContentLoaded", init);


/* ============================================================
   模型切换
   ------------------------------------------------------------
   不同模型对同一站点的判定可能不同，某些模型在网关下还可能不可用。
   这里列出 models.json 里的全部模型，并支持单独测试可用性。
   ============================================================ */

const MODEL_KEY = "webgo-model";

async function initModels() {
  const sel = $("#f-model");
  if (!sel) return;
  try {
    const r = await apiFetch("/api/models");
    sel.innerHTML = r.models
      .map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.id)}</option>`)
      .join("");
    // 记住上次选择
    const saved = localStorage.getItem(MODEL_KEY);
    const want = saved && r.models.some((m) => m.id === saved) ? saved : r.default;
    if (want) sel.value = want;
    sel.addEventListener("change", () => {
      localStorage.setItem(MODEL_KEY, sel.value);
      $("#model-state").textContent = "";
      $("#model-state").className = "model-state";
    });
  } catch (e) {
    sel.innerHTML = `<option>读取失败</option>`;
    console.warn("模型列表读取失败:", e.message);
  }
}

async function checkModel() {
  const sel = $("#f-model");
  const st = $("#model-state");
  if (!sel || !st) return;
  const btn = $("#btn-check-model");
  btn.disabled = true;
  st.className = "model-state busy";
  st.textContent = "测试中…";
  try {
    const r = await apiFetch("/api/models/check", {
      method: "POST",
      body: JSON.stringify({ model: sel.value }),
    });
    if (r.ok) {
      st.className = "model-state ok";
      st.textContent = "可用";
    } else {
      st.className = "model-state bad";
      st.textContent = "不可用：" + (r.reason || "未知原因");
    }
  } catch (e) {
    st.className = "model-state bad";
    st.textContent = "测试失败：" + e.message;
  } finally {
    btn.disabled = false;
  }
}
