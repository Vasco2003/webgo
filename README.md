# WEbGO · 资源导航站

一个**零依赖、纯静态**的资源导航网站。无需构建、无需服务器，把仓库接到 GitHub Pages 即可上线。

> 线上地址：https://vasco2003.github.io/webgo/

## 页面

| 页面 | 作用 |
|------|------|
| `index.html` | 首页：Hero + 搜索 + 精选 + 分类概览 + 热门标签 + 各分类预览 |
| `site.html?id=xxx` | **资源详情**：简介、为什么收录、标签、所属专题、同类推荐、直达/收藏 |
| `search.html?q=` | **搜索页**：关键词 + 分类 + 标签三重筛选，三种排序，状态同步到 URL |
| `category.html?id=` | 分类页：完整清单 + 站内搜索 + 分类内标签筛选 |
| `collections.html` | **专题合集**：人工编排的清单；`?id=xxx` 看单个专题 |
| `tags.html` | 标签云；`?tag=xxx` 看某标签下全部资源 |
| `ranking.html` | **排行榜**：总榜 Top 10 + 各分类 Top 5，带进度条 |
| `changelog.html` | **最近更新**：按收录日期/周分组的时间线 |
| `favorites.html` | 我的收藏（localStorage） |
| `submit.html` | **提交资源**：AI 辅助填写 + 生成 GitHub Issue |
| `admin.html` | **管理台**：输网址 → AI 自动生成条目 → 写入本地（需本地服务） |
| `about.html` | 关于页 |
| `404.html` | GitHub Pages 兜底 |

## 功能

- **全局搜索** —— 按名称 / 描述 / 域名 / 标签匹配，结果关键词高亮；`/` 聚焦，`Esc` 清空
- **分类浏览** —— 5 个分类，首页每类预览 4 个，可进入查看全部
- **标签索引** —— 同一资源跨分类按主题聚合，分类页还能就地按标签筛
- **详情页** —— 每个资源独立页面，含"为什么收录"、所属专题、同类推荐
- **独立搜索** —— `search.html?q=` 可分享链接，分类/标签/排序组合筛选
- **专题合集** —— 人工编排跨分类清单，如"前端入门七件套"
- **排行榜** —— 按推荐度排序，总榜 + 分类榜
- **最近更新** —— 按收录时间的时间线视图
- **提交资源** —— 纯静态方案：表单生成预填的 GitHub Issue 链接
- **收藏** —— 卡片右上角星标一键收藏，收藏页集中查看
- **深浅色主题** —— 手动切换 + 跟随系统，选择持久化
- **简洁布局** —— 顶栏一个按钮在「完整 / 简洁」之间切换。简洁布局只留网站图标和名称，
  收起描述、标签、侧栏、轮播和说明文字；卡片变成方块网格，一屏能看十几个站。
  选择记在 `localStorage`（`webgo-density`），首帧前就应用，不会闪一下完整布局
- **响应式** —— 手机 / 平板 / 桌面自适应；回到顶部按钮

## 目录结构

```
WEbGO/
├── index.html              # 首页
├── site.html               # 资源详情（?id=）
├── search.html             # 搜索（?q= &cat= &tag= &sort=）
├── category.html           # 分类页（?id=dev 等）
├── collections.html        # 专题合集（?id=）
├── tags.html               # 标签云 / 标签筛选
├── ranking.html            # 排行榜
├── changelog.html          # 最近更新
├── favorites.html          # 收藏
├── submit.html             # 提交资源
├── about.html              # 关于页
├── 404.html                # 404 兜底
├── data/
│   ├── sites.json          # ★ 唯一数据源：分类 + 站点清单
│   ├── collections.json    # 专题合集定义
│   └── icons.json          # 图标清单（脚本生成，勿手改）
├── assets/
│   ├── icons/              # 各站点本地图标（脚本抓取）
│   ├── vendor/
│   │   ├── icons.svg       # Lucide 界面图标 sprite
│   │   └── fonts/          # Geist 变量字体
│   ├── css/
│   │   ├── style.css       # 基础视觉层（色阶 + 语义变量 + 两套主题 + 卡片）
│   │   └── pages.css       # 新页面样式（详情/搜索/专题/更新/排行/提交）
│   └── js/
│       ├── core.js         # 共享：数据、卡片、搜索高亮、标签、收藏、主题
│       ├── home.js         # 首页
│       ├── site.js         # 资源详情页
│       ├── search.js       # 搜索页
│       ├── category.js     # 分类页
│       ├── collections.js  # 专题合集
│       ├── tags.js         # 标签页
│       ├── ranking.js      # 排行榜
│       ├── changelog.js    # 最近更新
│       ├── favorites.js    # 收藏页
│       └── submit.js       # 提交资源
├── scripts/
│   └── fetch-icons.mjs     # 站点图标抓取器（零依赖）
├── .github/workflows/
│   └── deploy.yml          # push 到 main 自动部署 GitHub Pages
├── .ref/                   # 本地参考资料（已 gitignore，不部署）
├── ARCHITECTURE.md
└── README.md
```

## 视觉方案

**Vercel 风格**：半透明玻璃卡片浮在铺满整页的极光渐变 + 网格背景上。

素材全部本地内置，运行时零外部请求：

| 素材 | 来源 | 许可 |
|------|------|------|
| 字体 | [Geist](https://github.com/vercel/geist-font) / Geist Mono（Vercel 官方开源字体） | SIL OFL 1.1 |
| 界面图标 | [Lucide](https://lucide.dev) v0.460.0，打包为本地 SVG sprite | ISC |
| 站点图标 | 构建期从各站点直接抓取，存本地 `assets/icons/` | 各站自有 |
| 首页插画 | 自绘生成，存 `assets/bg/` | 自有 |

界面图标 sprite 在 `assets/vendor/icons.svg`，用 `<svg class="icon"><use href="assets/vendor/icons.svg#i-图标名"></use></svg>` 引用。字号、颜色自动跟随 `currentColor`。

### 两种布局密度（简洁 / 完整）

顶栏固定区那两个按钮中的左一个是布局开关（右一是主题）。完整布局是默认值，什么都不写；简洁布局靠根元素上一个属性开启：

```html
<html data-density="simple">
```

- 该属性由 `core.js` 的 `applyStoredDensity()` / `toggleDensity()` 维护，值存 `localStorage: webgo-density`。
- 每个页面 `<head>` 里还有一小段内联脚本在首帧前把属性打上，避免先闪一下完整布局（和主题同一个做法）。
- 所有视觉差异集中写在 `style.css` 最后「简洁布局」那一节，用 `:root[data-density="simple"]` 做前缀，**只做减法**，默认态一条规则都不变。
- 切换时 `core.js` 会拿当前视口里的一块内容当锚点，切完滚回同一位置，免得用户一按按钮就被送出当前章节。

### 管理台（本地专用）

管理台用来加资源：输入网址 → AI 抓取并生成文案 → 确认 → 写入 `data/sites.json`。

**它只在本机跑，线上站点没有这一页**（`assets` 外的 `admin.html` 不进部署产物，
线上访问会 404）。原因是它需要抓取网页、调用 AI、写本地文件，纯静态站做不到。

打开方式：

1. 双击项目根目录的 `start-admin.bat`
2. 服务起来后自动打开 <http://localhost:8787/admin.html>
3. 改完内容点页面顶部「发布」，或双击 `publish.bat`

本地访问时，顶栏会自动多出一个「管理台」入口（在 GitHub 链接和主题按钮之间）；
线上访问时这个入口不出现，避免访客点进 404。

### 站点图标自动抓取

站点图标**不再依赖 Google favicon 服务**，由 `scripts/fetch-icons.mjs` 在构建期抓下来存本地：

```bash
node scripts/fetch-icons.mjs            # 抓缺失的
node scripts/fetch-icons.mjs --force    # 全部重抓
node scripts/fetch-icons.mjs --only github,mdn
node scripts/fetch-icons.mjs --concurrency 12
```

抓取策略（三级回退）：

1. **读站点首页 HTML**，解析 `<link rel="apple-touch-icon|icon">`，按声明的尺寸从大到小试
2. **常见路径**：`/apple-touch-icon.png` → `/favicon-32x32.png` → `/favicon.png` → `/favicon.ico`
3. **兜底**：先按域名走 Icon Horse 取站点真实图标；拿不到再走 Simple Icons 的单色品牌标记

几处关键判定：

- **择大不择先**：候选逐个下载，收下当前最大的那个，够 64px 就不再往后试。
  早年拿到 `/favicon.ico`（16px）就收工，导致图标在卡片 22px、详情页 40px 被放大发虚。
- **SVG 按矢量处理**：单色品牌 SVG 的 viewBox 常只写 32，但矢量放大不糊，不参与像素比较。
- **已有小图标会自动升级**：清单里宽高不足 64px 的，下次跑脚本会重抓一次；
  重抓失败或反而更小时保留旧图，不会把可用的图标弄没。

产物：
- `assets/icons/<id>.<ext>` —— 单个站点图标
- `data/icons.json` —— 清单，记录 `file / width / height / bytes / source`

前端只读这份清单，运行时零外部请求；某个站抓不到就回退到首字母色块（色相按站名哈希，稳定不跳）。

校验逻辑内置在脚本里：magic bytes 识别格式（PNG/ICO/SVG/GIF/JPEG/WebP）、单文件 ≤200KB、宽高 ≥16px，不合格的当失败处理。

**抓不到的原因**分三类，都是站点侧拒绝，不是脚本 bug：Cloudflare 挑战（`403` + `cf-mitigated: challenge`，如 Neal.fun、Flightradar24）、连接被重置（`ECONNRESET`，如 YouTube）、端口不可达（`CONNECT_TIMEOUT`，如 Radio Garden、AllTrails）。这类站会走到第三级兜底。

### 首页插画背景

`index.html` 的 hero 区用一张插画铺底（`assets/bg/illustration.webp`，19KB）：

- 插画本身**中间完全留白**，内容集中左右两侧，正好避开标题和搜索框
- 通过 `.hero::before` 的 `--hero-art` 变量施加，上下用 mask 淡出，没有硬接缝
- 深色模式下透明度压到 `0.055`，避免浅色插画把页面提亮
- 想换图：替换 `assets/bg/illustration.webp`，或改 `--hero-art` 变量

### 背景主体（正文区域）

`body::after` 铺 6 层径向渐变（蓝 / 紫 / 青）+ `body::before` 网格与噪点，都固定定位。
卡片用 `rgba(255,255,255,.58)` + `backdrop-filter: blur(4px) saturate(160%)`，背景从下方透出来。

## 视觉设计参考

视觉层重写时参考了高星 UI 开源项目的做法，原始代码拉在 `.ref/pico-main/`（已 gitignore，不进部署产物）：

- **[Pico.css](https://github.com/picocss/pico) · 16.8k★** —— 主要参考：
  - `scss/themes/default/_light.scss` / `_dark.scss`：两套主题用同名语义变量切换
  - `scss/components/_card.scss`：卡片只用 `card-background-color` / `card-border-color` / `card-box-shadow` 三个变量
  - `scss/themes/default/_schemes.scss`：`[data-theme]` + `prefers-color-scheme` 的三态优先级模型

借鉴要点：**色彩分层**（原始色阶 → 语义变量 → 组件）+ **单一 spacing/radius 基准** + **主题切换只改变量**。没有用它的 CSS 文件本身，保持零依赖。

## 设计原则

1. **数据与视图分离** —— 所有内容都在 `data/sites.json`，页面只负责渲染。增删资源只改 JSON。
2. **零构建** —— 原生 ES 模块 + Fetch，无打包、无框架、无 npm。克隆即用。
3. **语义化设计 token** —— 参考 [Pico.css](https://github.com/picocss/pico)（16.8k★）的做法：底层是一套中性色阶（zinc / slate），上面叠一层语义变量（`--text` `--card-bg` `--accent` …），组件只引用语义变量。换配色只改一处。
4. **三态主题** —— `data-theme` 可强制 `light` / `dark`，缺省跟随系统；首帧前内联脚本恢复偏好，避免白屏闪烁。
5. **静态托管** —— 纯 HTML/CSS/JS，可直接挂 GitHub Pages / Vercel / Cloudflare Pages。

## 本地预览

因为用了 `fetch` + ES 模块，需通过 http 打开（不能双击 `index.html`）：

```bash
cd WEbGO
python -m http.server 8080
# 或 npx serve .
```

访问 http://localhost:8080 。

如果要使用管理台（输网址自动生成条目），改用内置服务：

```bash
node scripts/serve.mjs
# 访问 http://localhost:8787/admin.html
```

## 新增资源

### 一条命令搞定（推荐）

`scripts/ingest.mjs` 把「抓取 → AI 写文案 → 下载图标 → 写入 JSON」串成一条命令：

```bash
node scripts/ingest.mjs https://obsidian.md               # 加一个
node scripts/ingest.mjs https://a.com https://b.com       # 批量
node scripts/ingest.mjs https://x.com --dry-run           # 只看结果不写文件
node scripts/ingest.mjs https://x.com --category 效率工具  # 强制指定分类
```

它会做四件事：

1. 抓页面 `og:title` / `og:description` / favicon（SPA 站点抓不到时用域名兜底）
2. 调 AI 生成 `name` / `desc` / `why` / `tags` / `category` / `popularity`
3. 下载 favicon 到 `assets/icons/`，更新 `data/icons.json`
4. 按 url 去重，写回 `data/sites.json`（格式化输出，diff 可读）

AI 凭据从 `~/.pi/agent/models.json` 自动读取（找带 deepseek 的 provider），
也可用环境变量覆盖：`WEBGO_AI_KEY` / `WEBGO_AI_BASE` / `WEBGO_AI_MODEL`。

### 在网页上提交

`submit.html` 提供两条路径：

- **用 AI 自动填写** —— 填网址 → 生成提示词 → 粘给任意 AI → 把返回的 JSON 粘回来 → 自动填表
- **直接填表** —— 手填后生成预填的 GitHub Issue 链接

### 管理台（`admin.html`）—— 输入网址自动生成条目

**这是最省事的用法**：启动本地服务后打开管理台，粘一个网址，AI 自动抓取并生成全部字段。

```bash
node scripts/serve.mjs
# 然后访问 http://localhost:8787/admin.html
```

流程：

1. 输入网址，点「分析」
2. 本地服务抓取该页面的 `og:title` / `og:description` / 正文摘录
3. 调 AI 生成 `name` / `desc` / `why` / `tags` / `category` / `popularity`
4. 页面展示出来，你可以直接改
5. 点「写入清单」→ 自动下载图标 → 写进 `data/sites.json`
6. 自己执行 `git push` 发布

**不需要 GitHub token。** 管理台只改本地文件，推送由你决定。

### 日常使用（三步）

**① 双击 `启动管理台.bat`**

服务起来后会自动打开浏览器到管理台，不用记命令、不用记端口。

**② 输网址，点分析，确认，写入**

**③ 点页面顶部的「发布」按钮**

或者双击 `发布.bat`。

发布条会告诉你状态：

| 状态 | 含义 |
|------|------|
| 🟡 有 N 处改动未发布 | 本地改了还没推 |
| 🟢 已全部发布，线上是最新的 | 干净 |
| 🔵 正在发布… | 提交 + 推送中 |
| 🔴 发布失败 | 看终端输出 |

推送会先试 `git push`，失败自动改走 GitHub API（这个网络环境下 git 协议经常不通）。
#### 图标状态可见

发布前能确认图标有没有抓到，三个地方都有提示：

1. **分析结果**：抓取完立刻显示「图标已抓到 180×180 PNG · 3.1KB」或「没有图标 · 页面上没找到可用的图标文件」
2. **列表计数**：顶部显示「35 / 35 · 1 个缺图标」
3. **列表行标记**：缺图标的行有橙色背景和「缺图标」徽章

还有「只看缺图标」开关，勾上就只显示缺图标的条目，方便批量补。

图标加载失败（文件被删或路径变了）会显示红色感叹号，不会静默回退。

### 数据库（SQLite）

`scripts/db.mjs` 用 Node 24 内置的 `node:sqlite`，**零依赖**，不需要 `npm install`。

#### 为什么要有数据库

`sites.json` 适合发布——静态站直接读它，不需要后端。
但不适合编辑：数组存标签、改一条要整体重写、没法做唯一性约束、查不了关联。

所以分工是：

```
data/webgo.db   ← 编辑时的真源（表结构、外键、唯一索引、FTS5 全文索引）
      │
      │  每次写操作后自动导出
      ▼
data/sites.json + icons.json + collections.json   ← 发布产物
      │
      ▼
GitHub Pages（纯静态，不需要数据库）
```

**数据库不进仓库也不部署**（已在 `.gitignore`），新环境首次启动会从 `sites.json` 自动导入。

#### 表结构

| 表 | 作用 |
|----|------|
| `categories` | 分类 |
| `sites` | 资源，`url` 唯一索引防重复 |
| `tags` / `site_tags` | 标签多对多，可统计、可反查 |
| `icons` | 图标，`site_id` 外键 |
| `collections` / `collection_sites` | 专题合集 |
| `sites_fts` | FTS5 全文索引，触发器自动同步 |
| `audit_log` | 增删改留痕 |

外键带 `ON DELETE CASCADE`，删资源会连带清掉标签关联和图标记录。

#### 接口

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/sites` | 列表，支持 `?q=` `?cat=` `?tag=` `?sort=popular\|newest\|name` `?limit=` |
| GET | `/api/sites/:id` | 单条，含分类、标签、图标、所属专题 |
| POST | `/api/sites` | 新建，`url` 重复会被拒 |
| PATCH | `/api/sites/:id` | 局部更新（含标签） |
| DELETE | `/api/sites/:id` | 删除，级联清理 |
| GET | `/api/categories` | 分类及各自数量 |
| GET | `/api/tags` | 标签及使用次数 |
| GET | `/api/meta` | 统计信息 |
| GET | `/api/check` | 数据完整性检查（缺图标 / 缺 why / 重名 / 孤儿标签） |
| POST | `/api/export` | 手动导出 json |

所有写接口执行成功后**自动导出** json，不用记得手动同步。

#### 示例

```bash
# 搜索
curl 'http://localhost:8787/api/sites?q=Git&sort=popular&limit=5'

# 按标签
curl 'http://localhost:8787/api/sites?tag=工具'

# 新建
curl -X POST http://localhost:8787/api/sites \
  -H 'Content-Type: application/json' \
  -d '{"site":{"id":"excalidraw","name":"Excalidraw",
       "url":"https://excalidraw.com","desc":"手绘风白板",
       "categoryId":"toolbox","tags":["绘图"],"popularity":79}}'

# 改一条
curl -X PATCH http://localhost:8787/api/sites/excalidraw \
  -H 'Content-Type: application/json' \
  -d '{"site":{"popularity":90}}'

# 完整性检查
curl http://localhost:8787/api/check
```

#### 中文搜索的取舍

FTS5 的 `unicode61` 分词器对中文不分词（整句当一个词），所以 `LIKE '%关键词%'` 才是中文的主力，
FTS 只对英文快。接口里两条路都留着，`q` 同时走 LIKE 和标签关联查询。
#### 为什么要起本地服务

浏览器做不了这两件事：

| 限制 | 原因 |
|------|------|
| 抓取目标网站 | 跨域（CORS），绝大多数站点不返回 `Access-Control-Allow-Origin` |
| 调 AI 接口 | `api.foxcoding.ai` 不返回 CORS 头，`fetch` 直接失败 |

`scripts/serve.mjs` 把这两个动作放到 Node 里执行，浏览器只跟它同源通信。服务同时托管整个站点，所以管理台和正式页面在同一个地址下。

#### 接口一览

| 方法 | 路径 | 作用 |
|------|------|------|
| POST | `/api/analyze` | `{ url }` → 抓取 + AI 生成，返回条目 |
| POST | `/api/commit` | `{ entry }` → 写入 sites.json + 下载图标 |
| GET | `/api/sites` | 当前清单 |
| DELETE | `/api/sites/:id` | 删除条目 |

### 手动编辑

编辑 `data/sites.json`，在对应分类的 `sites` 数组里加一项：

```json
{ "id": "唯一短id", "name": "站点名", "url": "https://example.com",
  "desc": "一句话描述", "tags": ["标签1", "标签2"] }
```

- `id` 可选但建议填：收藏功能以它为键，`featured` 也按它引用（不填则回退用 `url`）。
- `why` / `addedAt` / `popularity` 决定详情页文案、更新日志位置和排行榜名次，建议都填。
- 新增分类则往 `categories` 里加一个带 `id / name / icon / desc / sites` 的对象
  （`id` 会出现在 `category.html?id=` 里，请用英文短横线命名）。

### 新增一个专题

编辑 `data/collections.json`：

```json
{
  "id": "my-collection",
  "name": "专题名称",
  "icon": "rocket",
  "accent": "#0070f3",
  "summary": "一句话说明这个专题解决什么问题",
  "note": "可选：详情页顶部的提示",
  "sites": ["github", "mdn"]
}
```

`sites` 里填 `sites.json` 中的站点 `id`，顺序即展示顺序。

### 排行榜的说明

排行榜用的是 `popularity` —— **收录时人工评定的推荐度**，不是真实点击量。
纯静态站没有后端统计，所以这是"编辑推荐"而非"用户热度"。若将来要真实数据，需接分析服务。

展示时 `popularity`（0-100）由 `core.js` 的 `starCount()` 换算成 1-5 星，分档固定：
90+ 五星、75-89 四星、60-74 三星、45-59 二星、45 以下一星。
录入仍然填 0-100，星级不存进数据，改了分档全站自动跟着变。

## 部署到 GitHub Pages

已配置好，推送到 `main` 即自动发布：

- 工作流：`.github/workflows/deploy.yml`
- 仓库 Settings → Pages → Source 选 **GitHub Actions**
- 站点地址：`https://<用户名>.github.io/<仓库名>/`

> 仓库名不是 `<用户名>.github.io` 时，站点挂在子路径下，站内相对链接已按此处理。

## 首次推送

```bash
git init -b main
git add .
git commit -m "init: WEbGO resource site"
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```
