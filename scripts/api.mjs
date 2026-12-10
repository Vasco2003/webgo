/**
 * WEbGO API 路由
 *
 * 挂在 scripts/serve.mjs 的 HTTP 服务上。
 * 所有写操作成功后自动 exportToJson，保证静态站数据同步。
 */

import { execSync } from "node:child_process";
import { fetchIconForSite } from "./icons.mjs";
import {
  openDb, seedFromJson, getSiteData, getSite, searchSites,
  listTags, stats, createSite, updateSite, deleteSite,
  setIcon, exportToJson,
} from "./db.mjs";

let db = null;

/* 执行命令；成功返回 stdout，失败抛错（不再静默吞掉） */
function execStrict(cmd, cwd, timeout) {
  return execSync(cmd, {
    cwd, encoding: "utf8", timeout: timeout || 60000, stdio: "pipe",
  }).trim();
}

/* 找 GitHub token */
async function findGithubToken() {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  try {
    const { spawnSync } = await import("node:child_process");
    const out = spawnSync("git", ["credential", "fill"], {
      input: ["protocol=https", "host=github.com", "", ""].join(String.fromCharCode(10)),
      encoding: "utf8", timeout: 8000,
    });
    if (out.status === 0) {
      const m = (out.stdout || "").match(/^password=(.+)$/m);
      if (m) return m[1].trim();
    }
  } catch {}
  return null;
}

export async function initApi(dbPath) {
  db = openDb(dbPath);
  const r = await seedFromJson(db);
  if (r.seeded) console.log(`  数据库初始化：导入 ${r.count} 条资源`);
  else console.log(`  数据库已就绪：${r.count} 条资源`);
  return db;
}

export function getDb() {
  return db;
}

/* ============================================================
   路由表
   ============================================================ */

export async function handleApi(path, method, body, query) {
  /* ---------- 元信息 ---------- */

  if (path === "/api/meta" && method === "GET") {
    return { ok: true, stats: stats(db), tags: listTags(db) };
  }

  /* ---------- 站点 ---------- */

  if (path === "/api/sites" && method === "GET") {
    const rows = searchSites(db, {
      q: query.get("q") || "",
      category: query.get("cat") || "",
      tag: query.get("tag") || "",
      sort: query.get("sort") || "popular",
      limit: Number(query.get("limit")) || 500,
    });
    return { ok: true, total: rows.length, sites: rows, stats: stats(db) };
  }

  if (path === "/api/sites" && method === "POST") {
    const s = body.site || body;
    if (!s.id || !s.name || !s.url || !s.categoryId) {
      return { error: "缺少 id / name / url / categoryId", status: 400 };
    }
    const created = createSite(db, s);

    // 抓图标：写库 + 落盘（之前漏了这步，导致"分析显示抓到、提交后缺图标"）
    let iconInfo = null;
    try {
      const got = await fetchIconForSite(s.url, s.iconCandidates || [], s.id);
      if (got) {
        iconInfo = {
          file: got.file,
          width: got.width,
          height: got.height,
          bytes: got.bytes,
          source: got.source,
        };
        setIcon(db, s.id, iconInfo);
        console.log("  图标已写入:", got.file);
      } else {
        console.log("  图标未抓到:", s.url);
      }
    } catch (e) {
      console.log("  图标抓取失败:", e.message);
    }

    await exportToJson(db);
    return { ok: true, site: getSite(db, s.id), icon: iconInfo };
  }

  // /api/sites/:id
  const m = path.match(/^\/api\/sites\/([^/]+)$/);
  if (m) {
    const id = decodeURIComponent(m[1]);

    if (method === "GET") {
      const s = getSite(db, id);
      if (!s) return { error: "没找到", status: 404 };
      return { ok: true, site: s };
    }

    if (method === "PATCH" || method === "PUT") {
      const updated = updateSite(db, id, body.site || body);
      await exportToJson(db);
      return { ok: true, site: updated };
    }

    if (method === "DELETE") {
      const r = deleteSite(db, id);
      await exportToJson(db);
      return { ok: true, removed: r };
    }
  }

  /* ---------- 分类 ---------- */

  if (path === "/api/categories" && method === "GET") {
    return {
      ok: true,
      categories: db.prepare(
        `SELECT c.*, COUNT(s.id) AS count FROM categories c
         LEFT JOIN sites s ON s.category_id = c.id
         GROUP BY c.id ORDER BY c.sort`
      ).all(),
    };
  }

  /* ---------- 标签 ---------- */

  if (path === "/api/tags" && method === "GET") {
    return { ok: true, tags: listTags(db) };
  }

  /* ---------- 导出（手动触发） ---------- */

  if (path === "/api/export" && method === "POST") {
    const r = await exportToJson(db);
    return { ok: true, ...r };
  }

  /* ---------- 数据完整性检查 ---------- */

  if (path === "/api/check" && method === "GET") {
    const problems = [];

    // 缺图标
    const noIcon = db.prepare(
      "SELECT s.id, s.name FROM sites s LEFT JOIN icons i ON i.site_id=s.id WHERE i.site_id IS NULL"
    ).all();
    noIcon.forEach((r) => problems.push({ level: "warn", kind: "missing-icon", id: r.id, name: r.name }));

    // 缺 why
    const noWhy = db.prepare("SELECT id,name FROM sites WHERE why IS NULL OR why=''").all();
    noWhy.forEach((r) => problems.push({ level: "info", kind: "missing-why", id: r.id, name: r.name }));

    // 缺标签
    const noTag = db.prepare(
      "SELECT s.id,s.name FROM sites s LEFT JOIN site_tags st ON st.site_id=s.id WHERE st.site_id IS NULL"
    ).all();
    noTag.forEach((r) => problems.push({ level: "info", kind: "no-tags", id: r.id, name: r.name }));

    // 重名
    db.prepare("SELECT name,COUNT(*) n FROM sites GROUP BY name HAVING n>1").all()
      .forEach((r) => problems.push({ level: "warn", kind: "duplicate-name", name: r.name, count: r.n }));

    // 孤儿标签
    const orphan = db.prepare(
      "SELECT name FROM tags WHERE id NOT IN (SELECT tag_id FROM site_tags)"
    ).all();
    orphan.forEach((r) => problems.push({ level: "info", kind: "orphan-tag", name: r.name }));

    return { ok: true, problems, stats: stats(db) };
  }

  /* ---------- 发布状态 ---------- */

  if (path === "/api/publish-status" && method === "GET") {
    const { execSync } = await import("node:child_process");
    try {
      const st = execSync("git status --porcelain", {
        cwd: process.cwd(), encoding: "utf8",
      }).trim();
      const files = st ? st.split(String.fromCharCode(10)).map((l) => l.slice(3).trim()) : [];
      return { ok: true, dirty: files.length > 0, files };
    } catch (e) {
      return { ok: false, error: "读取 git 状态失败：" + e.message };
    }
  }

  /* ---------- 一键发布 ---------- */

  if (path === "/api/publish" && method === "POST") {
    const { spawnSync } = await import("node:child_process");
    const cwd = process.cwd();
    const msg = body.message || ("feat: 新增资源（" + new Date().toISOString().slice(0, 10) + "）");

    // 1) 提交
    let committed = false;
    const name = (() => { try { return execStrict("git config user.name", cwd); } catch { return ""; } })() || "vasco";
    const email = (() => { try { return execStrict("git config user.email", cwd); } catch { return ""; } })() || "webgo@local";
    try {
      const st = execStrict("git status --porcelain", cwd);
      if (st) {
        execStrict("git add -A", cwd);
        execStrict('git -c user.name="' + name + '" -c user.email="' + email + '" commit -m "' + msg.replace(/"/g, "'") + '"', cwd);
        committed = true;
      }
    } catch (e) {
      return { ok: false, error: "提交失败：" + String(e.message).slice(0, 200) };
    }

    // 2) 推送：先 git，失败走 API
    let pushed = false;
    const token = await findGithubToken();
    if (token) {
      try {
        execStrict('git -c credential.helper= push "https://Vasco2003:' + token + '@github.com/Vasco2003/webgo.git" main', cwd, 120000);
        pushed = true;
      } catch {}
    }

    if (!pushed && token) {
      const r = spawnSync(process.execPath, ["scripts/push-via-api.mjs", msg], {
        cwd, env: { ...process.env, GITHUB_TOKEN: token }, encoding: "utf8", timeout: 300000,
      });
      pushed = r.status === 0;
    }

    return { ok: true, committed, pushed };
  }

  return null; // 不是数据接口，交给调用方继续处理
}
