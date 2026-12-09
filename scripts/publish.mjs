/**
 * WEbGO 一键发布
 *
 * node scripts/publish.mjs              # 提交并推送
 * node scripts/publish.mjs -m "说明"     # 自定义提交信息
 * node scripts/publish.mjs --dry         # 只看会改什么，不提交
 *
 * 自动处理：
 *  · 检查有没有改动
 *  · git 协议不通时自动改走 GitHub API
 */

import { execSync, spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OWNER = "Vasco2003";
const REPO = "webgo";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const mi = args.indexOf("-m");
const MESSAGE =
  mi >= 0 ? args[mi + 1] : `feat: 新增资源（${new Date().toISOString().slice(0, 10)}）`;

const run = (cmd, opts = {}) =>
  execSync(cmd, { cwd: ROOT, encoding: "utf8", stdio: "pipe", ...opts }).trim();

function log(msg) {
  console.log(msg);
}

/** 找 GitHub token */
async function findToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;

  // 从 git credential 拿
  try {
    const out = spawnSync("git", ["credential", "fill"], {
      cwd: ROOT,
      input: "protocol=https\nhost=github.com\n\n",
      encoding: "utf8",
      timeout: 8000,
    });
    if (out.status === 0) {
      const m = out.stdout.match(/^password=(.+)$/m);
      if (m) return m[1].trim();
    }
  } catch {}

  return null;
}

async function main() {
  // 1) 有无改动
  const status = run("git status --porcelain");
  if (!status) {
    log("\n  没有改动，无需发布。\n");
    return;
  }

  log("\n  待发布的改动：");
  status.split("\n").forEach((l) => log("    " + l));

  if (DRY) {
    log("\n  [--dry] 未提交\n");
    return;
  }

  // 2) 提交
  log("\n  提交中…");
  run("git add -A");
  try {
    run(`git -c user.name="${run("git config user.name") || "vasco"}" ` +
        `-c user.email="${run("git config user.email") || "webgo@local"}" ` +
        `commit -m "${MESSAGE.replace(/"/g, '\\"')}"`);
    log("  已提交：" + MESSAGE);
  } catch (e) {
    log("  提交失败：" + String(e.message).slice(0, 200));
    return;
  }

  // 3) 推送：先试 git，失败改走 API
  log("\n  推送中…");
  const token = await findToken();

  let pushed = false;
  if (token) {
    try {
      run(`git -c credential.helper= push "https://Vasco2003:${token}@github.com/${OWNER}/${REPO}.git" main`, {
        timeout: 90000,
      });
      pushed = true;
      log("  已推送（git）");
    } catch {
      log("  git 推送失败，改用 GitHub API…");
    }
  }

  if (!pushed) {
    if (!token) {
      log("  找不到 GitHub token，跳过推送。请手动 git push");
      return;
    }
    log("  通过 API 推送…");
    const r = spawnSync(
      process.execPath,
      [join(ROOT, "scripts/push-via-api.mjs"), MESSAGE],
      { cwd: ROOT, env: { ...process.env, GITHUB_TOKEN: token }, encoding: "utf8", timeout: 300000 }
    );
    if (r.status === 0) {
      const tail = (r.stdout || "").trim().split("\n").slice(-3).join("\n");
      log(tail);
      pushed = true;
    } else {
      log("  API 推送也失败了：");
      log((r.stderr || r.stdout || "").slice(0, 400));
    }
  }

  if (pushed) {
    log("\n  ✅ 完成。GitHub Actions 大约 1 分钟后更新线上。");
    log("     线上地址：https://vasco2003.github.io/webgo/\n");
  }
}

main().catch((e) => {
  console.error("失败：", e.message);
  process.exit(1);
});
