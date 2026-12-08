#!/usr/bin/env node
/**
 * 通过 GitHub API 推送提交（当 git 协议被网络阻断、但 api.github.com 可用时使用）
 *
 * 用法: node scripts/push-via-api.mjs <BASE_SHA> "<commit message>"
 * 依赖: GITHUB_TOKEN 环境变量
 */
import { readFile, stat } from "node:fs/promises";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = "Vasco2003";
const REPO = "webgo";
const TOKEN = process.env.GITHUB_TOKEN;
const BASE_SHA = process.argv[2];
const MESSAGE = process.argv[3] || "update";

if (!TOKEN) { console.error("缺少 GITHUB_TOKEN"); process.exit(1); }
if (!BASE_SHA) { console.error("缺少 BASE_SHA（远端当前 sha）"); process.exit(1); }

const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

async function api(path, opts = {}) {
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
    throw new Error(`${opts.method || "GET"} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

/** 列出 base 与工作区之间差异的文件（含删除） */
function changedFiles() {
  const out = execSync(`git diff --name-status ${BASE_SHA} HEAD`, {
    cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
  });
  return out.trim().split("\n").filter(Boolean).map((line) => {
    const [status, ...rest] = line.split("\t");
    return { status: status[0], file: rest.join("\t") };
  });
}

async function main() {
  const changes = changedFiles();
  console.log(`差异文件: ${changes.length}`);

  // 1) 为每个新增/修改的文件建 blob，删除的跳过
  const entries = [];
  for (const { status, file } of changes) {
    if (status === "D") {
      entries.push({ path: file, sha: null, mode: "100644", type: "blob", deleted: true });
      continue;
    }
    const abs = join(ROOT, file);
    const st = await stat(abs);
    const buf = await readFile(abs);
    const blob = await api("/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content: buf.toString("base64"), encoding: "base64" }),
    });
    const mode = st.mode & 0o111 ? "100755" : "100644";
    entries.push({ path: file, sha: blob.sha, mode, type: "blob" });
    process.stdout.write(`  blob ${file} (${(buf.length / 1024).toFixed(1)}KB)\n`);
  }

  // 2) 取 base commit 的 tree 作为基础，构造新 tree
  const baseCommit = await api(`/git/commits/${BASE_SHA}`);
  const baseTree = baseCommit.tree.sha;

  // 用 tree entries 只列出变更项，其余保持
  const tree = await api("/git/trees", {
    method: "POST",
    body: JSON.stringify({
      base_tree: baseTree,
      tree: entries
        .filter((e) => !e.deleted)
        .map(({ path, sha, mode, type }) => ({ path, sha, mode, type })),
      // 删除项：GitHub API 用 sha=null 表示删除
    }),
  });
  console.log(`新 tree: ${tree.sha}`);

  // 3) 对删除项单独处理（tree API 不支持 base_tree 下的删除，需先构造）
  //    简化：先把删除项从 tree 里剔除 —— 用一个完整 tree 重建
  let finalTreeSha = tree.sha;
  const deleted = entries.filter((e) => e.deleted);
  if (deleted.length) {
    // 递归取新 tree 的全部内容，过滤掉要删的路径
    const full = await api(`/git/trees/${tree.sha}?recursive=1`);
    const delSet = new Set(deleted.map((d) => d.path));
    const kept = full.tree
      .filter((n) => n.type === "blob" && !delSet.has(n.path))
      .map((n) => ({ path: n.path, mode: n.mode, type: "blob", sha: n.sha }));
    const rebuilt = await api("/git/trees", {
      method: "POST",
      body: JSON.stringify({ tree: kept }),
    });
    finalTreeSha = rebuilt.sha;
    console.log(`删除 ${deleted.length} 个文件后重建 tree: ${finalTreeSha}`);
  }

  // 4) 建 commit
  const commit = await api("/git/commits", {
    method: "POST",
    body: JSON.stringify({ message: MESSAGE, tree: finalTreeSha, parents: [BASE_SHA] }),
  });
  console.log(`新 commit: ${commit.sha}`);

  // 5) 更新 main 引用
  await api("/git/refs/heads/main", {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });
  console.log(`✅ main -> ${commit.sha.slice(0, 7)}`);
}

main().catch((e) => { console.error("推送失败:", e.message); process.exit(1); });
