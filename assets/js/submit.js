/* WEbGO — 提交资源：submit.html
 * 纯静态，无后端：表单填完后生成一条 GitHub Issue 的预填链接。
 * 需要把 GITHUB 常量改成你的仓库，并确保已开启 Issues。
 */
import { loadData, initChrome, escapeHtml, icon } from "./core.js";

const $ = (s) => document.querySelector(s);

const GITHUB = {
  owner: "Vasco2003",
  repo: "webgo",
  label: "新资源",
};

function buildIssueUrl(form) {
  const title = `[新资源] ${form.name}`;
  const body = [
    `### 资源名称`,
    form.name,
    ``,
    `### 网址`,
    form.url,
    ``,
    `### 分类`,
    form.category,
    ``,
    `### 一句话描述`,
    form.desc,
    ``,
    `### 标签`,
    form.tags || "（无）",
    ``,
    `### 推荐理由`,
    form.why || "（无）",
    ``,
    `---`,
    `> 由 WEbGO 提交表单生成`,
  ].join("\n");

  const p = new URLSearchParams({ title, body, labels: GITHUB.label });
  return `https://github.com/${GITHUB.owner}/${GITHUB.repo}/issues/new?${p}`;
}

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = "请填写资源名称";
  if (!form.url.trim()) {
    errors.url = "请填写网址";
  } else {
    try {
      const u = new URL(form.url.trim());
      if (!/^https?:$/.test(u.protocol)) errors.url = "只支持 http / https";
    } catch {
      errors.url = "网址格式不对，要带 https://";
    }
  }
  if (!form.desc.trim()) errors.desc = "请写一句话描述";
  return errors;
}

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
  const previewEl = $("#preview");
  const errorEl = $("#form-error");

  const read = () => ({
    name: $("#name").value,
    url: $("#url").value,
    category: $("#category").value,
    desc: $("#desc").value,
    tags: $("#tags").value,
    why: $("#why").value,
  });

  // 实时预览
  const updatePreview = () => {
    const f = read();
    const issueUrl = buildIssueUrl(f);
    $("#issue-link").href = issueUrl;
    previewEl.innerHTML = `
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

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = read();
    const errors = validate(f);

    // 清掉旧错误
    formEl.querySelectorAll(".field").forEach((el) => el.classList.remove("has-error"));
    formEl.querySelectorAll(".field-error").forEach((el) => el.remove());
    errorEl.hidden = true;

    const keys = Object.keys(errors);
    if (keys.length) {
      for (const k of keys) {
        const input = formEl.querySelector(`[name="${k}"]`)?.closest(".field");
        if (input) {
          input.classList.add("has-error");
          input.insertAdjacentHTML("beforeend", `<span class="field-error">${escapeHtml(errors[k])}</span>`);
        }
      }
      errorEl.hidden = false;
      errorEl.textContent = "还有几项需要补一下";
      return;
    }

    // 校验通过：开新窗口去 GitHub
    window.open(buildIssueUrl(f), "_blank", "noopener");
    $("#done").hidden = false;
    $("#done").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  updatePreview();
}

document.addEventListener("DOMContentLoaded", init);
