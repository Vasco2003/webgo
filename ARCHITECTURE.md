# 架构说明（ARCHITECTURE）

## 目标
一个可长期维护、可直接部署的资源导航站：内容用 JSON 管理，前端渲染，托管在 GitHub Pages。

## 分层

| 层 | 位置 | 职责 |
|----|------|------|
| 数据层 | `data/sites.json` | 分类、站点、描述。唯一内容来源 |
| 视图层 | `index.html` + `assets/css` | 结构与样式，无业务数据 |
| 逻辑层 | `assets/js/app.js` | 拉取数据、渲染卡片、搜索过滤、分类筛选 |
| 交付层 | `.github/workflows/deploy.yml` | push → 构建产物 → GitHub Pages |

## 数据模型

```ts
type Site = { name: string; url: string; desc?: string };
type Category = { id: string; name: string; icon?: string; sites: Site[] };
type SiteData = { title?: string; subtitle?: string; categories: Category[] };
```

## 渲染流程
1. `fetch('data/sites.json')` → 得到 `SiteData`。
2. 用分类生成筛选 chip（"全部" + 各分类）。
3. 遍历分类/站点，过滤（分类选中 + 搜索关键词）后生成卡片网格。
4. 搜索输入实时过滤，无需请求后端。

## 部署流程
- 触发：`push` 到 `main` 或手动 `workflow_dispatch`。
- `actions/upload-pages-artifact` 打包整个仓库根目录 → `actions/deploy-pages` 发布。
- 无需 Node/构建步骤，产物即源码。

## 扩展方向（按需）
- **站内深链**：给分类加 `#/cat/dev` 路由，便于分享。
- **排序/置顶**：`Site` 增加 `weight` 字段，渲染前排序。
- **多语言**：`sites.json` 拆 `zh/en`，按 `navigator.language` 选择。
- **数据校验**：加一个 `scripts/validate.mjs`（CI 里跑）校验 JSON 结构与 URL 合法。
- **后端化**：若需提交/审核，可接 GitHub Issues 表单或轻量 API，前端风格不变。
