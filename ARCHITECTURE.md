# 架构说明（ARCHITECTURE）

## 目标
一个可长期维护、可直接部署的资源导航站：内容用 JSON 管理，前端用原生 ES 模块渲染，托管在 GitHub Pages。

## 分层

| 层 | 位置 | 职责 |
|----|------|------|
| 数据层 | `data/sites.json` | 分类、站点、标签、描述、精选。唯一内容来源 |
| 视图层 | 6 个 HTML + `assets/css/style.css` | 结构、样式、主题，无业务数据 |
| 逻辑层 | `assets/js/core.js` + 4 个页面脚本 | 拉数据、渲染卡片、搜索高亮、标签聚合、收藏、主题 |
| 交付层 | `.github/workflows/deploy.yml` | push → 打包根目录 → GitHub Pages |

## 页面与路由
无框架、无 SPA 路由。多页 + 查询参数，简单可预测、可直接分享链接：

| 路由 | 页面 | 依赖数据 |
|------|------|----------|
| `/` | 首页 | sites + icons |
| `/site.html?id=` | 资源详情 | sites + icons + collections |
| `/search.html?q=&cat=&tag=&sort=` | 搜索 | sites + icons |
| `/category.html?id=` | 分类 | sites + icons |

- `/` → 首页
- `/collections.html` / `?id=` → 专题列表 / 专题详情
- `/tags.html` / `?tag=工具` → 标签云 / 标签筛选
- `/ranking.html` → 排行榜
- `/changelog.html` → 最近更新
- `/favorites.html` → 收藏
- `/submit.html` → 提交资源
- `/about.html` → 关于
- `404.html` → Pages 兜底

**状态同步**：搜索页把 q/cat/tag/sort 写回 URL（`history.replaceState`），刷新和分享都能还原视图。

## 数据模型

```ts
type Site = {
  id?: string;         // 建议填：收藏的键、featured/collections 的引用；缺省回退 url
  name: string;
  url: string;
  desc?: string;
  tags?: string[];
  why?: string;        // 详情页"为什么收录"
  addedAt?: string;    // 收录日期 YYYY-MM-DD，供更新日志与"按收录时间"排序
  popularity?: number; // 收录推荐度 0-100；展示时换算成 1-5 星，供排行榜与"按推荐度"排序
};
type Category = {
  id: string;          // 出现在 category.html?id=
  name: string;
  icon?: string;       // emoji
  desc?: string;       // 分类页副标题 + 首页卡片描述
  sites: Site[];
};
type SiteData = {
  title?: string;
  subtitle?: string;
  description?: string;
  featured?: string[]; // 首页"精选推荐"，按 site.id 引用
  updatedAt?: string;
  categories: Category[];
};

// data/collections.json —— 专题合集
type Collection = {
  id: string;
  name: string;
  icon?: string;       // Lucide 图标名
  accent?: string;     // 主题色
  summary: string;     // 卡片上的简介
  note?: string;       // 详情页提示条
  sites: string[];     // 站点 id 列表，按展示顺序
};
type CollectionsData = { updatedAt?: string; items: Collection[] };
```

## 首页 hero 插画层

```
assets/bg/illustration.webp   1920x1080, 19KB
        |
        v
.hero::before   background-image: var(--hero-art)
                上下 mask 淡出，避免与页面底色硬接缝
                深色主题 --hero-art-opacity: 0.055
```

插画是「两侧有线稿、中间留白」的构图，正好避开 hero 的标题与搜索框。
因为它是浅色的，深色模式下必须把透明度压到 0.055，否则会把 hero 背景
提亮到 #283b42，导致次要文字对比度只有 3.47:1（不达 AA）。压到 0.055 后
背景回到 #1d3137，正文 10.7:1、次要 5.75:1、极淡 4.52:1，全部过 AA。

## 站点图标管线

```
data/sites.json
      │
      ▼
scripts/fetch-icons.mjs          构建期，零依赖
  ├─ 1. GET 站点首页 → 解析 <link rel="icon|apple-touch-icon">（按尺寸降序）
  ├─ 2. 常见路径兜底 /apple-touch-icon.png, /favicon-32x32.png, /favicon.ico …
  └─ 3. Simple Icons 品牌图标兜底（应对 Cloudflare 403）
      │
      ▼
assets/icons/<id>.<ext>  +  data/icons.json
      │
      ▼
前端 core.js: loadIcons() → setIconMap() → iconFile(site)
  命中   → <img src="assets/icons/x.png">
  未命中 → 首字母色块（色相按站名哈希，稳定不跳）
```

**为什么在构建期抓**：运行时调 Google favicon 服务有三个问题——隐私（把用户访问的站点列表给了第三方）、可用性（第三方挂了图标全空）、性能（每张卡片一次外部请求，移动端尤其慢）。构建期抓一次落盘，运行时零外部请求，还能进 CDN 缓存。

**校验**：magic bytes 识别真实格式（不信任 Content-Type），单文件 ≤200KB，宽高 ≥16px，小图标当失败处理。清单里保留 `source` 字段，方便追溯每个图标从哪来。

## core.js 的职责
页面脚本只写自己那点差异，公共能力全部在这里：

| 导出 | 作用 |
|------|------|
| `loadData()` | fetch + 错误包装 |
| `loadIcons()` / `setIconMap()` / `iconFile()` | 读本地图标清单并查表（不再请求 Google） |
| `allSites()` / `keyOf()` | 扁平化所有站点 / 取稳定键（id 或 url） |
| `matchSite()` | 搜索匹配：名称 / 描述 / 域名 / 标签 |
| `highlight()` | 先转义再 `<mark>` 高亮，避免 XSS |
| `tagIndex()` | 汇总标签及出现次数，降序 |
| `getFavs()` / `toggleFav()` / `onFavChange()` | localStorage 收藏，派发自定义事件 |
| `siteCard()` / `siteGrid()` | 卡片与网格 HTML |
| `initFavButtons()` | 事件委托绑定所有 ☆ 按钮（每页一次） |
| `initChrome()` | 主题 + 收藏委托 + 年份 + 回到顶部，每页一行调用 |
| `siteIndex()` | 按 id 建 Map，详情页 O(1) 查找 |
| `relatedSites()` | 同分类其它站点，按热度降序（详情页推荐） |
| `collectionsOf()` | 查出某站点属于哪些专题 |
| `SORTS` | 三种排序策略：popular / newest / name |

## 渲染流程
1. `loadData()` → `fetch('data/sites.json')`，失败给出可读错误。
2. 首页：统计 → 精选（featured）→ 分类概览卡 → 热门标签（前 14）→ 各分类前 4 个 + "查看全部"。
3. 搜索：输入即过滤，命中时隐藏浏览区、只显示结果网格并高亮关键词；`/` 聚焦、`Esc` 清空。
4. 分类页：读 `?id=`，找不到回落到第一个分类；渲染面包屑、标题、兄弟分类 chips、分类内标签 chips、网格。
5. 标签页：无 `tag` 参数时只显示标签云；有参数时显示该标签下资源 + 搜索。
6. 收藏页：从 localStorage 读键，过滤 `allSites()`；监听 `webgo-favs-change` 实时刷新。
7. 主题：`html[data-theme]` 优先，否则跟随 `prefers-color-scheme`；选择存 `localStorage`。

## 样式约定

参考 Pico.css 的分层思路，分三段：

1. **色阶**（`--zinc-*` / `--slate-*` / `--blue-*`）—— 原始颜色，不直接用在组件上。
2. **语义变量**（`--bg` / `--text` / `--text-muted` / `--card-bg` / `--accent` …）—— 组件只用这一层。浅色在 `:root`，深色在 `@media` 与 `[data-theme="dark"]` 两处同名重定义。
3. **组件** —— 只引语义变量，不写具体颜色值。

其他约定：

- 主题三态：`[data-theme="light"]` 强制浅色；`[data-theme="dark"]` 强制深色；无属性则跟随系统。首帧前由内联脚本写入 `dataset.theme`，避免 FOUC。
- 尺寸基准：`--spacing`、`--radius` / `--radius-sm` / `--radius-lg`、`--transition` 各一份，其余派生。
- 卡片结构：`position: relative` 容器 + `.card-link`（flex：`.card-avatar` + `.card-body`）+ 绝对定位的 `.fav`，整卡可点且 ☆ 不触发跳转。
- favicon 加载失败时由 `onerror` 就地替换为站名首字母色块，不留空洞。
- 对比度：正文与次要文字均过 WCAG AA（≥4.5:1），实测值记录在提交里。
- 断点：`720px`（导航横向滚动、网格 2 列）、`420px`（单列）。
- 动效：全部走 `--transition`，并在 `prefers-reduced-motion` 下禁用。

## 部署流程
- 触发：`push` 到 `main`，或手动 `workflow_dispatch`。
- `actions/upload-pages-artifact`（path: `.`）→ `actions/deploy-pages`。
- 无 Node、无构建步骤：产物就是源码。
- 站点在 `https://<user>.github.io/webgo/` 子路径下，站内链接用相对路径，404 页用绝对子路径。

## 扩展方向（按需）
- **排序/置顶**：`Site` 增加 `weight`，渲染前排序。
- **数据校验**：`scripts/validate.mjs` 在 CI 校验 JSON 结构与 URL 合法性、id 唯一，坏数据挡住部署。
- **搜索增强**：多维打分（名称命中 > 标签 > 描述）、拼音首字母。
- **导入/导出收藏**：把 localStorage 导出为 JSON 文件，可跨设备迁移。
- **后端化**：若需用户提交/审核，可接 GitHub Issues 表单，前端结构不变。
