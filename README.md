# WEbGO · 资源导航站

一个**零依赖、纯静态**的资源导航网站。无需构建、无需服务器，把仓库接到 GitHub Pages 即可上线。

## 架构

```
WEbGO/
├── index.html              # 单页入口
├── data/
│   └── sites.json          # ★ 唯一数据源：分类 + 站点清单
├── assets/
│   ├── css/style.css       # 样式（含深色模式 / 响应式）
│   └── js/app.js           # 渲染逻辑：加载 JSON → 渲染 + 搜索 + 分类筛选
├── .github/workflows/
│   └── deploy.yml          # 推送到 main 自动部署 GitHub Pages
├── ARCHITECTURE.md         # 架构说明
└── README.md
```

### 设计原则

1. **数据与视图分离** —— 所有内容都在 `data/sites.json`，页面只负责渲染。增删资源只改 JSON，不动代码。
2. **零构建** —— 浏览器原生 ES + Fetch，无打包、无框架、无 npm。克隆即用。
3. **静态托管** —— 纯 HTML/CSS/JS，可直接挂 GitHub Pages / Vercel / Cloudflare Pages。
4. **渐进增强** —— 搜索与分类在前端完成，首屏快；favicon 懒加载，失败自动隐藏。

## 本地预览

因为使用了 `fetch` 读取 JSON，需通过 http 打开（不能双击 `index.html`）：

```bash
# 任选其一
npx serve .
python -m http.server 8080
```

然后访问 http://localhost:8080。

## 新增一个资源

编辑 `data/sites.json`，在对应分类的 `sites` 数组里加一项：

```json
{ "name": "站点名", "url": "https://example.com", "desc": "一句话描述" }
```

新增分类则往 `categories` 里加一个带 `id / name / icon / sites` 的对象。

## 部署到 GitHub Pages

1. 在 GitHub 新建仓库并推送本项目（见下方命令）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 推送到 `main` 后，`deploy.yml` 自动发布，站点地址形如
   `https://<用户名>.github.io/<仓库名>/`。

## 首次推送

```bash
git init -b main
git add .
git commit -m "init: WEbGO resource site"
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```
