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
  // 分类说明由数据驱动，不再硬编码
  const list = categories
    .map((c) => `- ${c.id}｜${c.name}：${c.desc || "(无说明)"}`)
    .join(String.fromCharCode(10));

  return `你是资源导航站的分类编辑。请把下面这个网站归入最合适的分类，并生成条目。只输出 JSON。

【网址】${url}

【可选分类】
${list}

【怎么选分类】
第一步：主要形态是什么？
  · 内容平台（看视频/文章/音乐/逛社区）→ 先分流，别因内容涉及技术就归技术类
  · 干活用的工具（写代码/做设计/发布上线）→ 对应技术分类
  · 解决日常问题的服务 → 生活实用

第二步：对号入座

▸ 内容平台（来消费内容，不是来干活）
  - 视频平台、影视、动漫、直播        → film
  - 影视评分、片单、找片源            → film
  - 音乐、播客、电台                  → film
  - 文字社区、问答、论坛              → life
  - 纯娱乐、猎奇、互动玩具            → fun

▸ 干活用的工具
  - 写代码、调试、查文档、版本控制    → dev
  - 配色、字体、图标、插画、图片素材  → design
  - 课程、教程、路线图、练习题        → learn
  - 发布上线、云服务、托管            → deploy
  - 通用小工具（压缩/转格式/截图/笔记） → toolbox

▸ 日常服务
  - 吃饭、出行、健康、查资料、知识管理 → life

第三步：最容易错的三种
  ① 视频站即使内容全是编程教学，也是 film 不是 dev
     例：B站、YouTube、慕课视频区
  ② 问答社区即使话题偏技术，也是 life 不是 dev
     例：知乎、V2EX、Reddit
  ③ 通用笔记/知识库是 toolbox 不是 dev
     例：Obsidian、Notion

第四步：只看主页在做什么，不被技术词汇带偏。

【输出字段】
- name：简洁名称，保留官方原名
- desc：一句话描述，15-22 字，说清"解决什么问题"或"提供什么"
- why：为什么值得收录，40-60 字，具体，讲清比同类好在哪，不要"很好用"这类空话
- tags：2-4 个中文标签，每个 2-5 字
- category：从【可选分类】里选一个 id，必须完全匹配
- popularity：0-100 整数。通用必备 85+，好用 70-85，小众有用 55-70

只输出 JSON，不要 markdown 代码块：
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
