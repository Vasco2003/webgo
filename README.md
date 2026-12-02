# WEbGO · 资源导航站

一个**零依赖、纯静态**的资源导航网站。无需构建、无需服务器，把仓库接到 GitHub Pages 即可上线。

> 线上地址：https://vasco2003.github.io/webgo/

## 页面

| 页面 | 作用 |
|------|------|
| `index.html` | 首页：Hero + 搜索 + 分类概览 + 各分类预览（每类 4 个） |
| `category.html?id=<分类id>` | 分类页：该分类完整清单 + 站内搜索 + 兄弟分类切换 |
| `about.html` | 关于页：站点说明与使用方式 |
| `404.html` | GitHub Pages 未找到页面时的兜底 |

## 目录结构

```
WEbGO/
├── index.html              # 首页
├── category.html           # 分类页（?id=dev 等）
├── about.html              # 关于页
├── 404.html                # 404 兜底
├── data/
│   └── sites.json          # ★ 唯一数据源：分类 + 站点清单
├── assets/
│   ├── css/style.css       # 全站样式（深色/浅色 + 响应式）
│   └── js/
│       ├── core.js         # 共享：数据加载、卡片渲染、搜索匹配、主题
│       ├── home.js         # 首页逻辑
│       └── category.js     # 分类页逻辑
├── .github/workflows/
│   └── deploy.yml          # push 到 main 自动部署 GitHub Pages
├── ARCHITECTURE.md
└── README.md
```

## 设计原则

1. **数据与视图分离** —— 所有内容都在 `data/sites.json`，页面只负责渲染。增删资源只改 JSON。
2. **零构建** —— 原生 ES 模块 + Fetch，无打包、无框架、无 npm。克隆即用。
3. **静态托管** —— 纯 HTML/CSS/JS，可直接挂 GitHub Pages / Vercel / Cloudflare Pages。
4. **渐进增强** —— 搜索、分类、主题切换全在前端完成；favicon 懒加载，失败自动隐藏。

## 本地预览

因为用了 `fetch` + ES 模块，需通过 http 打开（不能双击 `index.html`）：

```bash
cd WEbGO
python -m http.server 8080
# 或 npx serve .
```

访问 http://localhost:8080 。

## 新增一个资源

编辑 `data/sites.json`，在对应分类的 `sites` 数组里加一项：

```json
{ "name": "站点名", "url": "https://example.com", "desc": "一句话描述", "tags": ["标签"] }
```

新增分类则往 `categories` 里加一个带 `id / name / icon / desc / sites` 的对象
（`id` 会出现在 `category.html?id=` 里，请用英文短横线命名）。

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
