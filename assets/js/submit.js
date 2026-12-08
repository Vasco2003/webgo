/* WEbGO — 提交资源：submit.html
 *
 * 两种提交方式：
 *   1. 「AI 解析」→ 生成提示词，粘给任意 AI，把返回的 JSON 粘回来自动填表
 *   2. 直接填表 → 生成预填的 GitHub Issue
 */
import { loadData, initChrome, escapeHtml, icon } from "./core.js";

const $ = (s) => document.querySelector(s);

const GITHUB = {
  owner: "Vasco2003",
  repo: "webgo",
  label: "新资源",
};

/* ---------- Issue 链接 ---------- */

function buildIssueBody(f) {
  return [
    `### 资源名称`,
    f.name,
    ``,
    `### 网址`,
    f.url,
    ``,
    `### 分类`,
    f.category,
    ``,
    `### 一句话描述`,
    f.desc,
    ``,
    `### 标签`,
    f.tags || "（无）",
    ``,
    `### 推荐理由`,
    f.why || "（无）",
    ``,
    `---`,
    `> 由 WEbGO 提交表单生成`,
  ].join("\n");
}

function buildIssueUrl(f) {
  const p = new URLSearchParams({
    title: `[新资源] ${f.name || f.url}`,
    body: buildIssueBody(f),
    labels: GITHUB.label,
  });
  return `https://github.com/${GITHUB.owner}/${GITHUB.repo}/issues/new?${p}`;
}

/* ---------- AI 提示词 ---------- */

function buildPrompt(url, categories) {
  return `我在维护一个中文资源导航站，请为下面这个网站生成一条收录条目，只输出 JSON，不要任何解释。

网址：${url}

已有的分类：
${categories.map((c) => `- ${c.name}（id: ${c.id}）：${c.desc || ""}`).join("\n")}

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

/* ---------- 校验 ---------- */

function validate(f) {
  const e = {};
  if (!f.name.trim()) e.name = "请填写资源名称";
  if (!f.url.trim()) e.url = "请填写网址";
  else {
    try {
      const u = new URL(f.url.trim());
      if (!/^https?:$/.test(u.protocol)) e.url = "只支持 http / https";
    } catch {
      e.url = "网址格式不对，要带 https://";
    }
  }
  if (!f.desc.trim()) e.desc = "请写一句话描述";
  return e;
}

/* ---------- 初始化 ---------- */

async function init() {
  initChrome();

  let data;
  try {
    data = await loadData();
  } catch {
    data = { categories: [] };
  }

  // 分类下拉
  $("#category").innerHTML =
    `<option value="">请选择</option>` +
    data.categories
      .map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`)
      .join("");

  const formEl = $("#submit-form");
  const read = () => ({
    name: $("#name").value,
    url: $("#url").value,
    category: $("#category").value,
    desc: $("#desc").value,
    tags: $("#tags").value,
    why: $("#why").value,
  });

  const fill = (o) => {
    if (o.name) $("#name").value = o.name;
    if (o.url) $("#url").value = o.url;
    if (o.desc) $("#desc").value = o.desc;
    if (o.why) $("#why").value = o.why;
    if (Array.isArray(o.tags)) $("#tags").value = o.tags.join(", ");
    if (o.category) {
      const match = data.categories.find(
        (c) => c.id === o.category || c.name === o.category
      );
      if (match) $("#category").value = match.name;
    }
  };

  /* ---- 预览 ---- */

  const updatePreview = () => {
    const f = read();
    $("#issue-link").href = buildIssueUrl(f);
    $("#preview").innerHTML = `
      <div class="preview-head">${icon("github")}将要提交到 GitHub Issues</div>
      <dl class="preview-dl">
        <dt>标题</dt><dd>${escapeHtml(`[新资源] ${f.name || "（未填写）"}`)}</dd>
        <dt>网址</dt><dd>${escapeHtml(f.url || "（未填写）")}</dd>
        <dt>分类</dt><dd>${escapeHtml(f.category || "（未选择）")}</dd>
        <dt>描述</dt><dd>${escapeHtml(f.desc || "（未填写）")}</dd>
        <dt>标签</dt><dd>${escapeHtml(f.tags || "（无）")}</dd>
        <dt>理由</dt><dd>${escapeHtml(f.why || "（无）")}</dd>
      </dl>`;
  };

  formEl.addEventListener("input", updatePreview);

  /* ---- AI 面板 ---- */

  const aiPanel = $("#ai-panel");
  const promptBox = $("#ai-prompt");
  const jsonBox = $("#ai-json");
  const aiMsg = $("#ai-msg");

  $("#ai-toggle").addEventListener("click", () => {
    const url = $("#url").value.trim();
    if (!url) {
      $("#url").focus();
      alert("请先填写网址");
      return;
    }
    promptBox.value = buildPrompt(url, data.categories);
    aiPanel.hidden = false;
    aiMsg.textContent = "";
    promptBox.scrollIntoView({ behavior: "smooth", block: "center" });
  });

  $("#ai-copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(promptBox.value);
      aiMsg.textContent = "提示词已复制，粘给任意 AI 即可";
    } catch {
      promptBox.select();
      aiMsg.textContent = "已选中，请按 Ctrl+C 复制";
    }
  });

  $("#ai-apply").addEventListener("click", () => {
    const raw = jsonBox.value.trim();
    if (!raw) {
      aiMsg.textContent = "请先粘贴 AI 返回的 JSON";
      return;
    }
    try {
      const clean = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
      const s = clean.indexOf("{");
      const e = clean.lastIndexOf("}");
      if (s < 0 || e < 0) throw new Error("没找到 JSON 对象");
      const obj = JSON.parse(clean.slice(s, e + 1));

      fill(obj);
      updatePreview();
      aiMsg.textContent = "已填入表单，检查一下就可以提交了";
      aiPanel.hidden = true;
    } catch (err) {
      aiMsg.textContent = "解析失败：" + err.message;
    }
  });

  $("#ai-close").addEventListener("click", () => {
    aiPanel.hidden = true;
  });

  /* ---- 提交 ---- */

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = read();
    const errors = validate(f);

    formEl.querySelectorAll(".field").forEach((el) => el.classList.remove("has-error"));
    formEl.querySelectorAll(".field-error").forEach((el) => el.remove());
    $("#form-error").hidden = true;

    const keys = Object.keys(errors);
    if (keys.length) {
      for (const k of keys) {
        const field = formEl.querySelector(`[name="${k}"]`)?.closest(".field");
        if (field) {
          field.classList.add("has-error");
          field.insertAdjacentHTML(
            "beforeend",
            `<span class="field-error">${escapeHtml(errors[k])}</span>`
          );
        }
      }
      $("#form-error").hidden = false;
      $("#form-error").textContent = "还有几项需要补一下";
      return;
    }

    window.open(buildIssueUrl(f), "_blank", "noopener");
    $("#done").hidden = false;
    $("#done").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  updatePreview();
}

document.addEventListener("DOMContentLoaded", init);
