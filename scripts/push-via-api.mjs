#!/usr/bin/env node
/**
 * 通过 GitHub API 推送（当 git 协议被网络阻断、只有 api.github.com 可用时使用）
 *
 * 用法: GITHUB_TOKEN=xxx node scripts/push-via-api.mjs
 *
 * 原理：
 *  1. 取远端 main 的 tree，拿到每个文件的 blob sha
 *  2. 在本地计算每个文件的 blob sha（用 git hash-object，不依赖提交历史）
 *  3. 只上传 sha 不同的文件
 *  4. 建新 tree + commit，更新 main 引用
 *
 * 这样完全不要求本地存在远端提交对象，断网重连后也能用。
 */

import { readFile, stat } from "node:fs/promises";
import { readdirSync } from "node:fs";
import { execSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = "Vasco2003";
const REPO = "webgo";
const BRANCH = "main";
const TOKEN = process.env.GITHUB_TOKEN;
const MESSAGE = process.argv[2] || "update";

if (!TOKEN) {
  console.error("缺少 GITHUB_TOKEN");
  process.exit(1);
}

const API = `https://api.github.com/repos/${OWNER}/${REPO}`;

/* 不参与部署与同步的路径 */
const SKIP = [".git/", "_attic/", ".ref/", "node_modules/", ".preview-"];
const SKIP_EXACT = new Set([".git"]);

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
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** 本地所有应同步的文件 */
function listLocal() {
  const out = [];
  const walk = (dir) => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name);
      const rel = full.slice(ROOT.length + 1).split("\\").join("/");
      if (SKIP_EXACT.has(rel)) continue;
      if (SKIP.some((s) => rel.startsWith(s))) continue;
      if (ent.name === ".gitignore") {
        // .gitignore 本身要同步
      }
      if (ent.isDirectory()) walk(full);
      else out.push(rel);
    }
  };
  walk(ROOT);
  return out.sort();
}

/** 用 git hash-object 算本地 blob sha（与 GitHub 一致） */
function localBlobSha(rel) {
  return execSync(`git hash-object "${rel}"`, {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
}

async function main() {
  // 1) 远端当前状态
  const ref = await api(`/git/refs/heads/${BRANCH}`);
  const baseSha = ref.object.sha;
  console.log(`远端 ${BRANCH}: ${baseSha.slice(0, 7)}`);

  const commit = await api(`/git/commits/${baseSha}`);
  const baseTree = commit.tree.sha;
  const treeData = await api(`/git/trees/${baseTree}?recursive=1`);

  const remote = new Map();
  for (const n of treeData.tree) {
    if (n.type === "blob") remote.set(n.path, n.sha);
  }
  console.log(`远端文件数: ${remote.size}`);

  // 2) 对比
  const local = listLocal();
  const upload = [];
  const remove = [];

  for (const rel of local) {
    const sha = localBlobSha(rel);
    if (remote.get(rel) !== sha) upload.push({ rel, sha });
  }
  const localSet = new Set(local);
  for (const path of remote.keys()) {
    if (!localSet.has(path)) remove.push(path);
  }

  console.log(`需上传: ${upload.length} | 需删除: ${remove.length}`);
  if (!upload.length && !remove.length) {
    console.log("已是最新，无需提交");
    return;
  }

  // 3) 建 blob
  const entries = [];
  for (const { rel, sha } of upload) {
    const buf = await readFile(join(ROOT, rel));
    const blob = await api("/git/blobs", {
      method: "POST",
      body: JSON.stringify({ content: buf.toString("base64"), encoding: "base64" }),
    });
    const st = await stat(join(ROOT, rel));
    entries.push({
      path: rel,
      sha: blob.sha,
      mode: st.mode & 0o111 ? "100755" : "100644",
      type: "blob",
    });
    process.stdout.write(`  ${rel} (${(buf.length / 1024).toFixed(1)}KB)\n`);
  }

  // 4) 建 tree（保留远端未变的部分，去掉要删的）
  const kept = [];
  for (const [path, sha] of remote) {
    if (remove.includes(path)) continue;
    if (upload.some((u) => u.rel === path)) continue; // 会被新 blob 覆盖
    // 取 mode
    const node = treeData.tree.find((n) => n.path === path);
    kept.push({ path, mode: node?.mode || "100644", type: "blob", sha });
  }

  const newTree = await api("/git/trees", {
    method: "POST",
    body: JSON.stringify({ tree: [...kept, ...entries] }),
  });
  console.log(`新 tree: ${newTree.sha}`);

  // 5) commit + 更新引用
  const newCommit = await api("/git/commits", {
    method: "POST",
    body: JSON.stringify({ message: MESSAGE, tree: newTree.sha, parents: [baseSha] }),
  });
  console.log(`新 commit: ${newCommit.sha.slice(0, 7)}`);

  await api(`/git/refs/heads/${BRANCH}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: newCommit.sha, force: false }),
  });
  console.log(`✅ ${BRANCH} -> ${newCommit.sha.slice(0, 7)}`);
}

main().catch((e) => {
  console.error("推送失败:", e.message);
  process.exit(1);
});
