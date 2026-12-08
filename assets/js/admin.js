/* WEbGO — 管理台
 *
 * 为什么这样设计：
 *   · AI 端点不支持跨域（实测 Failed to fetch），浏览器里调不了
 *   · GitHub API 支持跨域（allow-origin: *），可以直接写文件
 * 所以：AI 那一步交给用户自己粘，写文件这一步由浏览器直接提交。
 *
 * Token 只存在 localStorage，只用于 api.github.com。
 */
import { loadData, initChrome, escapeHtml, icon, keyOf } from "./core.js";

const $ = (s) => document.querySelector(s);

const REPO = { owner: "Vasco2003", repo: "webgo", branch: "main" };
const API = `https://api.github.com/repos/${REPO.owner}/${REPO.repo}`;
const TOKEN_KEY = "webgo-admin-token";

let DATA = null;
let ICONS = {};
let TOKEN = localStorage.getItem(TOKEN_KEY) || "";
let SHA_SITES = null; // 当前 sites.json 的 blob sha，更新时要带
let SHA_ICONS = null;

/* ============================================================
   GitHub 封装
   ============================================================ */

async function gh(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(opts.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text.slice(0, 200);
    try {
      msg = JSON.parse(text).message || msg;
    } catch {}
    throw new Error(`${res.status} ${msg}`);
  }
  return text ? JSON.parse(text) : null;
}

/** 读远端某个文件，返回 { content(对象), sha } */
async function ghGetJson(file) {
  const r = await gh(`/contents/${file}?ref=${REPO.branch}`);
  const raw = atob(r.content.replace(/\n/g, ""));
  // atob 得到的是 latin1，需要按 UTF-8 解码
  const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  const text = new TextDecoder().decode(bytes);
  return { content: JSON.parse(text), sha: r.sha };
}

/** 写远端文件 */
async function ghPut(file, obj, sha, message) {
  const text = JSON.stringify(obj, null, 2) + "\n";
  // UTF-8 安全地转 base64
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  const content = btoa(bin);

  return gh(`/contents/${file}`, {
    method: "PUT",
    body: JSON.stringify({ message, content, sha, branch: REPO.branch }),
  });
}

/* ============================================================
   连接
   ============================================================ */

async function connect() {
  const msg = $("#conn-msg");
  const status = $("#conn-status");
  msg.textContent = "校验中…";
  status.textContent = "校验中";

  try {
    const r = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json" },
    });
    if (!r.ok) throw new Error(`token 无效（HTTP ${r.status}）`);
    const user = await r.json();

    // 顺便确认对这个仓库有写权限
    const repo = await gh("");
    if (!repo.permissions?.push) {
      throw new Error(`${user.login} 对这个仓库没有写权限`);
    }

    localStorage.setItem(TOKEN_KEY, TOKEN);
    status.textContent = `已连接 · ${user.login}`;
    status.classList.add("ok");
    msg.textContent = "可以提交了";
  } catch (e) {
    status.textContent = "未连接";
    status.classList.remove("ok");
    msg.textContent = "连接失败：" + e.message;
  }
}

function disconnect() {
  TOKEN = "";
  localStorage.removeItem(TOKEN_KEY);
  $("#conn-status").textContent = "未连接";
  $("#conn-status").classList.remove("ok");
  $("#conn-msg").textContent = "已清除本地 token";
  $("#token").value = "";
}

/* ============================================================
   AI 提示词
   ============================================================ */

function buildPrompt(url) {
  return `我在维护一个中文资源导航站，请为下面这个网站生成一条收录条目，只输出 JSON，不要任何解释。

网址：${url}

已有的分类：
${DATA.categories.map((c) => `- ${c.name}（id: ${c.id}）：${c.desc || ""}`).join("\n")}

分类含义：
- 开发工具：写代码、调试、查文档、版本控制、包管理
- 设计资源：配色、字体、图标、插画、图片素材、界面设计
- 学习成长：课程、教程、路线图、练习题、技术书
- 部署托管：把网站或应用发布到线上、云服务
- 效率工具：绘图、压缩、格式转换、JSON 处理、截图等日常小工具

输出字段：
- name：简洁名称，保留官方原名
- desc：一句话描述，15-22 字，说清"解决什么问题"
- why：为什么值得收录，40-60 字，要具体，讲清比同类好在哪，不要"很好用"这类空话
- tags：2-4 个中文标签数组
- category：从上面分类的 id 里选一个
- popularity：0-100 整数，推荐度。通用必备 85+，小众有用 60-75

只输出这样的 JSON：
{"name":"","desc":"","why":"","tags":[],"category":"","popularity":80}`;
}

/* ============================================================
   预览表单
   ============================================================ */

function fillForm(o, url) {
  $("#f-name").value = o.name || "";
  $("#f-url").value = o.url || url || "";
  $("#f-desc").value = o.desc || "";
  $("#f-tags").value = Array.isArray(o.tags) ? o.tags.join(", ") : o.tags || "";
  $("#f-why").value = o.why || "";
  $("#f-pop").value = o.popularity ?? 80;

  const wanted = o.category || "";
  const match =
    DATA.categories.find((c) => c.id === wanted) ||
    DATA.categories.find((c) => c.name === wanted);
  $("#f-category").value = match ? match.id : DATA.categories[0]?.id || "";
}

function readForm() {
  return {
    name: $("#f-name").value.trim(),
    url: $("#f-url").value.trim(),
    category: $("#f-category").value,
    desc: $("#f-desc").value.trim(),
    tags: $("#f-tags").value.split(",").map((s) => s.trim()).filter(Boolean),
    why: $("#f-why").value.trim(),
    popularity: Number($("#f-pop").value) || 70,
  };
}

/* ============================================================
   提交
   ============================================================ */

function logLine(text, kind = "") {
  const box = $("#submit-log");
  box.hidden = false;
  const line = document.createElement("div");
  line.className = "admin-log-line" + (kind ? " " + kind : "");
  line.textContent = text;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
  return line;
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

async function submit() {
  const f = readForm();
  const msg = $("#submit-msg");
  $("#submit-log").innerHTML = "";
  $("#submit-log").hidden = false;

  if (!TOKEN) {
    msg.textContent = "请先在第一步连接 GitHub";
    return;
  }
  if (!f.name || !f.url || !f.desc) {
    msg.textContent = "名称、网址、描述都是必填";
    return;
  }

  msg.textContent = "提交中…";

  try {
    // 1) 拉最新数据（避免用旧 sha）
    logLine("读取远端 sites.json…");
    const sites = await ghGetJson("data/sites.json");
    const icons = await ghGetJson("data/icons.json");
    DATA = sites.content;
    ICONS = icons.content;

    // 2) 去重
    const norm = (u) => u.replace(/\/$/, "");
    const dup = DATA.categories.flatMap((c) => c.sites).find((s) => norm(s.url) === norm(f.url));
    if (dup) {
      logLine(`已存在：${dup.name}`, "warn");
      msg.textContent = `这个网址已经在清单里了（${dup.name}）`;
      return;
    }

    // 3) 生成 id
    let id = slugify(f.name || new URL(f.url).hostname);
    const allIds = new Set(DATA.categories.flatMap((c) => c.sites.map((s) => s.id)));
    if (allIds.has(id)) id = `${id}-${Date.now().toString(36).slice(-4)}`;
    logLine(`分配 id：${id}`);

    // 4) 放进分类
    const cat = DATA.categories.find((c) => c.id === f.category) || DATA.categories[0];
    cat.sites.push({
      id,
      name: f.name,
      url: f.url,
      desc: f.desc,
      tags: f.tags.slice(0, 4),
      why: f.why,
      addedAt: new Date().toISOString().slice(0, 10),
      popularity: Math.max(0, Math.min(100, f.popularity)),
    });
    logLine(`已加入分类：${cat.name}`);

    // 5) 图标
    //    浏览器跨域抓不到目标站的图标，所以让用户自己传一个，
    //    或者直接跳过（前端会回退到首字母色块）。
    const fileInput = $("#icon-file");
    const picked = fileInput?.files?.[0];
    if (picked) {
      try {
        logLine(`读取本地图标：${picked.name}（${(picked.size / 1024).toFixed(1)}KB）`);
        const buf = new Uint8Array(await picked.arrayBuffer());
        let ext = null;
        if (buf[0] === 0x89 && buf[1] === 0x50) ext = "png";
        else if (buf[0] === 0x00 && buf[1] === 0x00) ext = "ico";
        else if (buf[0] === 0xff && buf[1] === 0xd8) ext = "jpg";
        else {
          const head = new TextDecoder().decode(buf.subarray(0, 200));
          if (head.includes("<svg")) ext = "svg";
        }
        if (!ext) throw new Error("不认识的图片格式");

        const path = `assets/icons/${id}.${ext}`;
        let bin = "";
        for (const b of buf) bin += String.fromCharCode(b);
        await gh(`/contents/${path}`, {
          method: "PUT",
          body: JSON.stringify({
            message: `icon: ${f.name}`,
            content: btoa(bin),
            branch: REPO.branch,
          }),
        });
        ICONS[id] = { file: path, width: 32, height: 32, bytes: buf.length, source: "admin-upload" };
        logLine(`图标已上传：${path}`);
      } catch (e) {
        logLine("图标上传失败：" + e.message, "warn");
      }
    } else {
      logLine("未选择图标，前端会回退到首字母色块", "warn");
    }

    // 6) 写回两个文件
    logLine("写入 data/sites.json…");
    await ghPut("data/sites.json", DATA, sites.sha, `feat: 新增资源 ${f.name}`);

    logLine("写入 data/icons.json…");
    await ghPut("data/icons.json", ICONS, icons.sha, `data: 更新图标清单（${f.name}）`);

    const total = DATA.categories.reduce((n, c) => n + c.sites.length, 0);
    logLine(`完成！清单共 ${total} 个资源`, "ok");
    msg.innerHTML = `已提交。GitHub Actions 正在部署，约 1 分钟后 <a href="https://vasco2003.github.io/webgo/" target="_blank" rel="noopener">线上</a> 会更新。`;

    // 刷新列表
    await loadList();
  } catch (e) {
    logLine("失败：" + e.message, "err");
    msg.textContent = "提交失败，看下面的日志";
  }
}

/* ============================================================
   现有资源列表
   ============================================================ */

let LIST_CACHE = [];

function renderList(filter = "") {
  const q = filter.toLowerCase();
  const rows = LIST_CACHE.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.url.toLowerCase().includes(q) ||
      (s.tags || []).some((t) => t.toLowerCase().includes(q))
  );

  $("#list-count").textContent = `${rows.length} / ${LIST_CACHE.length}`;
  $("#list-rows").innerHTML = rows
    .map(
      (s) => `
      <div class="admin-list-row">
        <span class="card-avatar">
          ${ICONS[s.id]
            ? `<img class="favicon" src="${escapeHtml(ICONS[s.id].file)}" alt="" loading="lazy">`
            : `<span class="favicon-fallback">${escapeHtml((s.name || "?").charAt(0).toUpperCase())}</span>`}
        </span>
        <span class="admin-list-text">
          <strong>${escapeHtml(s.name)}</strong>
          <em>${escapeHtml(s.desc || "")}</em>
        </span>
        <span class="admin-list-cat">${escapeHtml(s.catName)}</span>
        <button class="admin-del" type="button" data-del="${escapeHtml(s.id)}"
                title="删除 ${escapeHtml(s.name)}">${icon("x")}</button>
      </div>`
    )
    .join("");
}

async function loadList() {
  try {
    // 优先用远端最新（管理台要看到真实状态）
    if (TOKEN) {
      const sites = await ghGetJson("data/sites.json");
      const icons = await ghGetJson("data/icons.json");
      DATA = sites.content;
      ICONS = icons.content;
    }
  } catch {
    /* 无 token 或失败就用本地 */
  }

  LIST_CACHE = DATA.categories.flatMap((c) =>
    c.sites.map((s) => ({ ...s, catName: c.name }))
  );
  renderList($("#list-filter").value);
}

/** 删掉一个资源 */
async function deleteSite(id) {
  if (!TOKEN) return;
  const site = LIST_CACHE.find((s) => s.id === id);
  if (!site) return;
  if (!confirm(`确定删除「${site.name}」？`)) return;

  try {
    const sites = await ghGetJson("data/sites.json");
    const icons = await ghGetJson("data/icons.json");
    const data = sites.content;

    let removed = false;
    for (const c of data.categories) {
      const i = c.sites.findIndex((s) => s.id === id);
      if (i >= 0) {
        c.sites.splice(i, 1);
        removed = true;
        break;
      }
    }
    if (!removed) return;

    await ghPut("data/sites.json", data, sites.sha, `chore: 移除资源 ${site.name}`);

    if (icons.content[id]) {
      delete icons.content[id];
      await ghPut("data/icons.json", icons.content, icons.sha, `data: 移除图标 ${site.name}`);
    }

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

  try {
    DATA = await loadData();
    const r = await fetch("data/icons.json", { cache: "no-cache" });
    ICONS = r.ok ? await r.json() : {};
  } catch {
    DATA = { categories: [] };
  }

  // 分类下拉
  $("#f-category").innerHTML = DATA.categories
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
    .join("");

  // token 回填
  if (TOKEN) {
    $("#token").value = TOKEN;
    connect();
  }

  /* ---- 事件 ---- */

  $("#btn-connect").addEventListener("click", () => {
    TOKEN = $("#token").value.trim();
    if (!TOKEN) {
      $("#conn-msg").textContent = "请先填 token";
      return;
    }
    connect();
  });

  $("#btn-disconnect").addEventListener("click", disconnect);

  $("#btn-gen-prompt").addEventListener("click", () => {
    const url = $("#new-url").value.trim();
    if (!url) {
      $("#new-url").focus();
      $("#gen-msg").textContent = "请先填网址";
      return;
    }
    $("#prompt-out").value = buildPrompt(url);
    $("#step-ai").hidden = false;
    $("#gen-msg").textContent = "";
    $("#step-ai").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  $("#btn-copy-prompt").addEventListener("click", async () => {
    const box = $("#prompt-out");
    try {
      await navigator.clipboard.writeText(box.value);
      $("#parse-msg").textContent = "提示词已复制";
    } catch {
      box.select();
      $("#parse-msg").textContent = "已选中，按 Ctrl+C 复制";
    }
  });

  $("#btn-parse").addEventListener("click", () => {
    const raw = $("#ai-out").value.trim();
    const msg = $("#parse-msg");
    if (!raw) {
      msg.textContent = "请先粘贴 AI 返回的 JSON";
      return;
    }
    try {
      const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      const s = clean.indexOf("{");
      const e = clean.lastIndexOf("}");
      if (s < 0 || e < 0) throw new Error("没找到 JSON 对象");
      const o = JSON.parse(clean.slice(s, e + 1));

      fillForm(o, $("#new-url").value.trim());
      $("#step-preview").hidden = false;
      msg.textContent = "";
      $("#step-preview").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (err) {
      msg.textContent = "解析失败：" + err.message;
    }
  });

  $("#btn-submit").addEventListener("click", submit);

  $("#btn-download").addEventListener("click", () => {
    const f = readForm();
    const blob = new Blob([JSON.stringify(f, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${slugify(f.name || "site")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("#list-filter").addEventListener("input", (e) => renderList(e.target.value));

  $("#list-rows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-del]");
    if (btn) deleteSite(btn.dataset.del);
  });

  await loadList();
}

document.addEventListener("DOMContentLoaded", init);
