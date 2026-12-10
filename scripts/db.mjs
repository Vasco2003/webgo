/**
 * WEbGO 数据层 —— SQLite（Node 内置 node:sqlite，零依赖）
 *
 * 设计要点：
 *  · sites.json 是「发布产物」，数据库是「编辑时的真源」
 *  · 每次改动后导出回 data/sites.json，保证静态站不需要后端也能跑
 *  · 标签用关联表，避免 JSON 数组难以查询
 *  · 全文索引用 FTS5，搜索走 SQL 而不是前端过滤
 */

import { DatabaseSync } from "node:sqlite";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DB_PATH = join(ROOT, "data/webgo.db");
const SITES_JSON = join(ROOT, "data/sites.json");
const COLLECTIONS_JSON = join(ROOT, "data/collections.json");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS categories (
  id    TEXT PRIMARY KEY,
  name  TEXT NOT NULL,
  icon  TEXT,
  description TEXT,
  sort  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sites (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  url         TEXT NOT NULL,
  description TEXT,
  why         TEXT,
  popularity  INTEGER NOT NULL DEFAULT 70,
  added_at    TEXT,
  updated_at  TEXT,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sites_category   ON sites(category_id);
CREATE INDEX IF NOT EXISTS idx_sites_popularity ON sites(popularity DESC);
CREATE INDEX IF NOT EXISTS idx_sites_added      ON sites(added_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sites_url ON sites(url);

CREATE TABLE IF NOT EXISTS tags (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS site_tags (
  site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  tag_id  INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (site_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_site_tags_tag ON site_tags(tag_id);

CREATE TABLE IF NOT EXISTS icons (
  site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  file    TEXT NOT NULL,
  width   INTEGER,
  height  INTEGER,
  bytes   INTEGER,
  source  TEXT,
  fetched_at TEXT
);

CREATE TABLE IF NOT EXISTS collections (
  id       TEXT PRIMARY KEY,
  name     TEXT NOT NULL,
  icon     TEXT,
  accent   TEXT,
  summary  TEXT,
  note     TEXT,
  sort     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS collection_sites (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  site_id       TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, site_id)
);

/* 编辑日志：谁在什么时候改了什么 */
CREATE TABLE IF NOT EXISTS audit_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      TEXT NOT NULL,
  action  TEXT NOT NULL,
  site_id TEXT,
  detail  TEXT
);

/* 全文索引（含中文需 trigram，这里用 unicode61 + 前缀匹配兜底） */
CREATE VIRTUAL TABLE IF NOT EXISTS sites_fts USING fts5(
  name, description, why,
  content='sites',
  content_rowid='rowid',
  tokenize='unicode61'
);

CREATE TRIGGER IF NOT EXISTS sites_ai AFTER INSERT ON sites BEGIN
  INSERT INTO sites_fts(rowid, name, description, why)
  VALUES (new.rowid, new.name, new.description, new.why);
END;

CREATE TRIGGER IF NOT EXISTS sites_ad AFTER DELETE ON sites BEGIN
  INSERT INTO sites_fts(sites_fts, rowid, name, description, why)
  VALUES ('delete', old.rowid, old.name, old.description, old.why);
END;

CREATE TRIGGER IF NOT EXISTS sites_au AFTER UPDATE ON sites BEGIN
  INSERT INTO sites_fts(sites_fts, rowid, name, description, why)
  VALUES ('delete', old.rowid, old.name, old.description, old.why);
  INSERT INTO sites_fts(rowid, name, description, why)
  VALUES (new.rowid, new.name, new.description, new.why);
END;
`;

const now = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);

/* ============================================================
   打开数据库
   ============================================================ */

export function openDb(path = DB_PATH) {
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  return db;
}

/* ============================================================
   从 sites.json 导入（首次建库 / 重置）
   ============================================================ */

/**
 * 从 sites.json 导入/补齐数据。
 *
 *  · 数据库为空 → 全量导入
 *  · 数据库已有数据 → 增量补齐（json 有但库里没有的分类和站点）
 *    这样手动改了 json 再启动服务，数据不会丢。
 */
export async function seedFromJson(db) {
  const exists = db.prepare("SELECT COUNT(*) AS n FROM sites").get().n;
  const isFirstRun = exists === 0;

  const data = JSON.parse(await readFile(SITES_JSON, "utf8"));
  const icons = existsSync(join(ROOT, "data/icons.json"))
    ? JSON.parse(await readFile(join(ROOT, "data/icons.json"), "utf8"))
    : {};

  // 分类描述会作为 AI 提示词的一部分，必须跟 json 保持一致，所以用 UPSERT
  const insertCat = db.prepare(
    `INSERT INTO categories (id,name,icon,description,sort) VALUES (?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       icon = excluded.icon,
       description = excluded.description,
       sort = excluded.sort`
  );
  const insertSite = db.prepare(
    `INSERT OR IGNORE INTO sites
     (id,name,url,description,why,popularity,added_at,category_id) VALUES (?,?,?,?,?,?,?,?)`
  );
  const insertTag = db.prepare("INSERT OR IGNORE INTO tags (name) VALUES (?)");
  const getTag = db.prepare("SELECT id FROM tags WHERE name = ?");
  const linkTag = db.prepare(
    "INSERT OR IGNORE INTO site_tags (site_id,tag_id) VALUES (?,?)"
  );
  const insertIcon = db.prepare(
    "INSERT OR IGNORE INTO icons (site_id,file,width,height,bytes,source,fetched_at) VALUES (?,?,?,?,?,?,?)"
  );

  let siteCount = 0;

  db.exec("BEGIN");
  try {
    data.categories.forEach((c, i) => {
      insertCat.run(c.id, c.name, c.icon || null, c.desc || null, i);
      for (const s of c.sites) {
        insertSite.run(
          s.id, s.name, s.url, s.desc || null, s.why || null,
          s.popularity ?? 70, s.addedAt || null, c.id
        );
        siteCount++;
        for (const t of s.tags || []) {
          insertTag.run(t);
          const tag = getTag.get(t);
          if (tag) linkTag.run(s.id, tag.id);
        }
        const ic = icons[s.id];
        if (ic) {
          insertIcon.run(
            s.id, ic.file, ic.width ?? null, ic.height ?? null,
            ic.bytes ?? null, ic.source ?? null, now()
          );
        }
      }
    });

    // 专题
    if (existsSync(COLLECTIONS_JSON)) {
      const col = JSON.parse(await readFile(COLLECTIONS_JSON, "utf8"));
      const insertCol = db.prepare(
        "INSERT OR REPLACE INTO collections (id,name,icon,accent,summary,note,sort) VALUES (?,?,?,?,?,?,?)"
      );
      const linkCol = db.prepare(
        "INSERT OR IGNORE INTO collection_sites (collection_id,site_id,position) VALUES (?,?,?)"
      );
      (col.items || []).forEach((c, i) => {
        insertCol.run(c.id, c.name, c.icon || null, c.accent || null,
                      c.summary || null, c.note || null, i);
        c.sites.forEach((sid, pos) => linkCol.run(c.id, sid, pos));
      });
    }

    db.prepare("INSERT OR REPLACE INTO meta (key,value) VALUES (?,?)")
      .run("seeded_at", now());

    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }

  const total = db.prepare("SELECT COUNT(*) AS n FROM sites").get().n;
  return { seeded: isFirstRun, imported: siteCount, count: total };
}

/* ============================================================
   查询
   ============================================================ */

/** 完整清单（按分类组织，结构同 sites.json） */
export function getSiteData(db) {
  const meta = Object.fromEntries(
    db.prepare("SELECT key,value FROM meta").all().map((r) => [r.key, r.value])
  );

  const cats = db.prepare("SELECT * FROM categories ORDER BY sort, name").all();
  const tagsBySite = new Map();
  for (const r of db.prepare(
    `SELECT st.site_id, t.name FROM site_tags st
     JOIN tags t ON t.id = st.tag_id ORDER BY t.name`
  ).all()) {
    if (!tagsBySite.has(r.site_id)) tagsBySite.set(r.site_id, []);
    tagsBySite.get(r.site_id).push(r.name);
  }

  return {
    title: meta.title || "WEbGO",
    subtitle: meta.subtitle || "",
    description: meta.description || "",
    featured: [],
    categories: cats.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      desc: c.description || "",
      sites: db.prepare(
        "SELECT * FROM sites WHERE category_id = ? ORDER BY added_at DESC, name"
      ).all(c.id).map((s) => ({
        id: s.id,
        name: s.name,
        url: s.url,
        desc: s.description || "",
        tags: tagsBySite.get(s.id) || [],
        why: s.why || "",
        addedAt: s.added_at || "",
        popularity: s.popularity,
      })),
    })),
  };
}

/** 单个站点（含分类、图标、所属专题） */
export function getSite(db, id) {
  const s = db.prepare(
    `SELECT s.*, c.name AS category_name, c.icon AS category_icon
     FROM sites s JOIN categories c ON c.id = s.category_id WHERE s.id = ?`
  ).get(id);
  if (!s) return null;

  const tags = db.prepare(
    "SELECT t.name FROM site_tags st JOIN tags t ON t.id = st.tag_id WHERE st.site_id = ? ORDER BY t.name"
  ).all(id).map((r) => r.name);

  const icon = db.prepare("SELECT * FROM icons WHERE site_id = ?").get(id) || null;

  const collections = db.prepare(
    `SELECT c.id, c.name, c.summary FROM collection_sites cs
     JOIN collections c ON c.id = cs.collection_id WHERE cs.site_id = ?`
  ).all(id);

  return {
    id: s.id,
    name: s.name,
    url: s.url,
    desc: s.description || "",
    why: s.why || "",
    popularity: s.popularity,
    addedAt: s.added_at,
    category: { id: s.category_id, name: s.category_name, icon: s.category_icon },
    tags,
    icon,
    collections,
  };
}

/** 搜索：优先 FTS5，中文关键词用 LIKE 兜底 */
export function searchSites(db, { q = "", category = "", tag = "", sort = "popular", limit = 200 } = {}) {
  const where = [];
  const params = [];

  if (category) {
    where.push("s.category_id = ?");
    params.push(category);
  }
  if (tag) {
    where.push(`s.id IN (SELECT st.site_id FROM site_tags st
                 JOIN tags t ON t.id = st.tag_id WHERE t.name = ?)`);
    params.push(tag);
  }
  if (q) {
    // 同时用 LIKE（对中文可靠）和 FTS（对英文快）
    where.push(`(s.name LIKE ? OR s.description LIKE ? OR s.why LIKE ? OR s.url LIKE ?
                 OR s.id IN (SELECT st.site_id FROM site_tags st
                             JOIN tags t ON t.id = st.tag_id WHERE t.name LIKE ?))`);
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }

  const orderBy = {
    popular: "s.popularity DESC, s.name",
    newest: "s.added_at DESC, s.name",
    name: "s.name",
  }[sort] || "s.popularity DESC";

  const sql = `
    SELECT s.*, c.name AS category_name, i.file AS icon_file
    FROM sites s
    JOIN categories c ON c.id = s.category_id
    LEFT JOIN icons i ON i.site_id = s.id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${orderBy}
    LIMIT ?
  `;

  return db.prepare(sql).all(...params, limit).map((s) => ({
    id: s.id,
    name: s.name,
    url: s.url,
    desc: s.description || "",
    why: s.why || "",
    popularity: s.popularity,
    addedAt: s.added_at,
    categoryId: s.category_id,
    categoryName: s.category_name,
    icon: s.icon_file,
    tags: db.prepare(
      "SELECT t.name FROM site_tags st JOIN tags t ON t.id = st.tag_id WHERE st.site_id = ? ORDER BY t.name"
    ).all(s.id).map((r) => r.name),
  }));
}

/** 标签统计 */
export function listTags(db) {
  return db.prepare(
    `SELECT t.name, COUNT(st.site_id) AS count
     FROM tags t LEFT JOIN site_tags st ON st.tag_id = t.id
     GROUP BY t.id HAVING count > 0 ORDER BY count DESC, t.name`
  ).all();
}

/** 统计 */
export function stats(db) {
  const sites = db.prepare("SELECT COUNT(*) AS n FROM sites").get().n;
  const cats = db.prepare("SELECT COUNT(*) AS n FROM categories").get().n;
  const tags = db.prepare("SELECT COUNT(*) AS n FROM tags").get().n;
  const missingIcon = db.prepare(
    "SELECT COUNT(*) AS n FROM sites s LEFT JOIN icons i ON i.site_id = s.id WHERE i.site_id IS NULL"
  ).get().n;
  const dupNames = db.prepare(
    "SELECT name, COUNT(*) AS n FROM sites GROUP BY name HAVING n > 1"
  ).all();
  return { sites, categories: cats, tags, missingIcon, duplicateNames: dupNames };
}

/* ============================================================
   写入
   ============================================================ */

function log(db, action, siteId, detail) {
  db.prepare("INSERT INTO audit_log (at,action,site_id,detail) VALUES (?,?,?,?)")
    .run(now(), action, siteId || null, detail ? JSON.stringify(detail) : null);
}

function setTags(db, siteId, tags) {
  db.prepare("DELETE FROM site_tags WHERE site_id = ?").run(siteId);
  const insTag = db.prepare("INSERT OR IGNORE INTO tags (name) VALUES (?)");
  const getTag = db.prepare("SELECT id FROM tags WHERE name = ?");
  const link = db.prepare("INSERT OR IGNORE INTO site_tags (site_id,tag_id) VALUES (?,?)");
  for (const t of tags || []) {
    const name = String(t).trim();
    if (!name) continue;
    insTag.run(name);
    const row = getTag.get(name);
    if (row) link.run(siteId, row.id);
  }
}

export function createSite(db, s) {
  const exists = db.prepare("SELECT id FROM sites WHERE id = ? OR url = ?").get(s.id, s.url);
  if (exists) throw new Error(`已存在：${exists.id}`);

  const cat = db.prepare("SELECT id FROM categories WHERE id = ?").get(s.categoryId);
  if (!cat) throw new Error(`分类不存在：${s.categoryId}`);

  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO sites (id,name,url,description,why,popularity,added_at,updated_at,category_id)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      s.id, s.name, s.url, s.desc || null, s.why || null,
      s.popularity ?? 70, s.addedAt || today(), now(), s.categoryId
    );
    setTags(db, s.id, s.tags);
    log(db, "create", s.id, { name: s.name });
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return getSite(db, s.id);
}

export function updateSite(db, id, patch) {
  const cur = db.prepare("SELECT * FROM sites WHERE id = ?").get(id);
  if (!cur) throw new Error("站点不存在");

  const fields = [];
  const vals = [];
  const map = {
    name: "name", url: "url", desc: "description", why: "why",
    popularity: "popularity", addedAt: "added_at", categoryId: "category_id",
  };
  for (const [k, col] of Object.entries(map)) {
    if (patch[k] !== undefined) {
      fields.push(`${col} = ?`);
      vals.push(patch[k]);
    }
  }
  if (!fields.length && patch.tags === undefined) return getSite(db, id);

  db.exec("BEGIN");
  try {
    if (fields.length) {
      fields.push("updated_at = ?");
      vals.push(now());
      db.prepare(`UPDATE sites SET ${fields.join(", ")} WHERE id = ?`).run(...vals, id);
    }
    if (patch.tags !== undefined) setTags(db, id, patch.tags);
    log(db, "update", id, patch);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return getSite(db, id);
}

export function deleteSite(db, id) {
  const cur = db.prepare("SELECT name FROM sites WHERE id = ?").get(id);
  if (!cur) throw new Error("站点不存在");
  db.prepare("DELETE FROM sites WHERE id = ?").run(id);
  log(db, "delete", id, { name: cur.name });
  return { id, name: cur.name };
}

export function setIcon(db, siteId, icon) {
  db.prepare(
    `INSERT OR REPLACE INTO icons (site_id,file,width,height,bytes,source,fetched_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run(siteId, icon.file, icon.width ?? null, icon.height ?? null,
        icon.bytes ?? null, icon.source ?? null, now());
  log(db, "icon", siteId, icon);
}

/* ============================================================
   导出回 JSON（静态站用）
   ============================================================ */

export async function exportToJson(db) {
  const data = getSiteData(db);

  // 保留原来的 title/subtitle/featured
  let orig = {};
  try {
    orig = JSON.parse(await readFile(SITES_JSON, "utf8"));
  } catch {}

  const out = {
    title: orig.title || data.title,
    subtitle: orig.subtitle || data.subtitle,
    description: orig.description || data.description,
    featured: orig.featured || [],
    categories: data.categories,
  };

  await writeFile(SITES_JSON, JSON.stringify(out, null, 2) + "\n");

  // 图标清单
  const icons = {};
  for (const r of db.prepare("SELECT * FROM icons ORDER BY site_id").all()) {
    icons[r.site_id] = {
      file: r.file,
      width: r.width,
      height: r.height,
      bytes: r.bytes,
      source: r.source,
    };
  }
  await writeFile(join(ROOT, "data/icons.json"), JSON.stringify(icons, null, 2) + "\n");

  // 专题
  const cols = db.prepare("SELECT * FROM collections ORDER BY sort").all();
  if (cols.length) {
    const items = cols.map((c) => ({
      id: c.id,
      name: c.name,
      icon: c.icon,
      accent: c.accent,
      summary: c.summary,
      note: c.note,
      sites: db.prepare(
        "SELECT site_id FROM collection_sites WHERE collection_id = ? ORDER BY position"
      ).all(c.id).map((r) => r.site_id),
    }));
    await writeFile(
      COLLECTIONS_JSON,
      JSON.stringify({ updatedAt: today(), items }, null, 2) + "\n"
    );
  }

  return { sites: out.categories.reduce((n, c) => n + c.sites.length, 0) };
}
