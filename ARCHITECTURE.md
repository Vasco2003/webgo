# 架构说明（ARCHITECTURE）

## 目标
一个可长期维护、可直接部署的资源导航站：内容用 JSON 管理，前端用原生 ES 模块渲染，托管在 GitHub Pages。

## 分层

| 层 | 位置 | 职责 |
|----|------|------|
| 数据层 | `data/sites.json` | 分类、站点、标签、描述。唯一内容来源 |
| 视图层 | `index.html` / `category.html` / `about.html` / `404.html` + `assets/css/style.css` | 结构、样式、主题，无业务数据 |
| 逻辑层 | `assets/js/core.js` `home.js` `category.js` | 拉数据、渲染卡片、搜索过滤、主题持久化 |
| 交付层 | `.github/workflows/deploy.yml` | push → 打包根目录 → GitHub Pages |

## 页面与路由
无框架、无 SPA 路由，用多页 + 查询参数，简单可预测：

- `/` → 首页（分类概览 + 预览 + 全局搜索）
- `/category.html?id=dev|design|learn|deploy` → 分类页
- `/about.html` → 关于
- `404.html` → Pages 兜底

## 数据模型

```ts
type Site = {
  id?: string;         // 可选，用于 featured 引用 / 深链
  name: string;
  url: string;
  desc?: string;
  tags?: string[];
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
  featured?: string[]; // 预留：首页精选（按 site.id）
  categories: Category[];
};
```

## 渲染流程
1. `loadData()` → `fetch('data/sites.json')`，失败给出可读错误。
2. 首页：统计分类数/资源数 → 渲染分类概览卡 → 渲染各分类前 4 个站点 + "查看全部"。
3. 搜索：输入即过滤（名称 / 描述 / 域名 / 标签），命中时隐藏概览、只显示结果网格；`/` 键聚焦搜索框。
4. 分类页：读 `?id=`，找不到就回落到第一个分类；渲染面包屑、标题、兄弟分类 chips、完整网格 + 站内搜索。
5. 主题：`html[data-theme]` 优先，否则跟随 `prefers-color-scheme`；选择存 `localStorage`。

## 部署流程
- 触发：`push` 到 `main`，或手动 `workflow_dispatch`。
- `actions/upload-pages-artifact`（path: `.`）→ `actions/deploy-pages`。
- 无 Node、无构建步骤：产物就是源码。
- 站点在 `https://<user>.github.io/webgo/` 子路径下，站内链接用相对路径，404 页用绝对子路径。

## 扩展方向（按需）
- **精选区**：`featured` 字段已预留，首页可加"编辑推荐"横条。
- **排序/置顶**：`Site` 增加 `weight` 字段，渲染前排序。
- **标签页**：由 `tags` 汇总生成 `tag.html?t=xxx`，做交叉索引。
- **数据校验**：`scripts/validate.mjs` 在 CI 里校验 JSON 结构与 URL 合法性，坏数据直接挡住部署。
- **收藏**：`localStorage` 存收藏的 `site.id`，首页加"我的收藏"。
- **后端化**：若需用户提交/审核，可接 GitHub Issues 表单，前端结构不变。
