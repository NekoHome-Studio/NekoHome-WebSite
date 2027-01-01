# NekoHome-WebSite

纯前端单页应用（SPA），零构建、零依赖安装，开箱即用。

## 功能特性

- **首页**：海报式底边落版，大字工作室名（支持 SVG 内联字标或本地 Manrope 600 字体）与操作入口位于画面下方，完整保留中上方的固定背景图；滚动时文字轻柔上移渐隐（CTA 按钮保持稳定可点）
- **关于**：左侧简介文字（无卡片盒），右侧 3:2 形象图；标签为轻量纯文字（间隔号分隔，非胶囊）
- **作品**：横向展陈目录，按配置顺序展示 GitHub 仓库名、简介、Star / Fork 数、主语言、话题、更新时间和项目主页；API 失败时保留重试与直达仓库入口
- **参与与交流**：通用的 `contacts` 渠道清单，可自由配置任意社区链接、展示值、复制按钮和补充说明
- **页脚**：三栏居中布局，含可配置名称（文字 / 跟随工作室名 / 图片）、4 个页面跳转与 ICP 备案号
- **全局**：顶栏底部细线指示器随当前页顺畅移动、各页面收敛的进场动画
- **滚动**：Lenis 惯性平滑滚动，内容驱动、无整屏吸附；降级时回退原生平滑滚动
- **主题**：天青瓷双主题（纯净月白 / 深靛墨实底 + 天青点缀），顶栏正圆按钮切换，默认跟随系统，选择记忆在 localStorage；首屏夜景区域始终保持浅色前景确保对比度
- **背景**：固定背景图（`assets/background.webp`，由 ffmpeg 自 jpg 转换）+ 柔和上下渐层遮罩；正文画布默认完全不透明实底，无光晕、无玻璃拟态、无渐变文字
- **字体**：首页主标题备用本地托管的 Manrope SemiBold（latin 子集 WOFF2，来自官方 Google Fonts 分发，SIL OFL 1.1 许可证文本见 `assets/fonts/OFL.txt`），无远程运行时依赖

## 本地运行

在项目根目录启动静态服务器（不能直接双击 `file://` 打开站点）：

```bash
# 任选一种
python -m http.server 8000
npx serve .
```

然后访问 http://127.0.0.1:8000/

## 自定义配置

站点配置和作品列表分别读取 `data/config.json`、`data/repos.json`（若某文件返回 HTTP 404，会尝试回退同目录的 `.example.json`；其他 HTTP 错误和 JSON 格式错误不会被掩盖）。**所有部署到静态站点的 JSON 都对访客公开**，不要放入令牌或其他秘密。


| 文件 | 内容 |
| --- | --- |
| `data/config.json` | 工作室信息、联系渠道、字号、版权、ICP 和滚动参数 |
| `data/repos.json` | 仓库链接数组，例如 `["https://github.com/NekoHome-Studio/NekoHome-WebSite"]` |
| `assets/logo-title.svg` | 顶栏 / 页脚 / 首页主标题字标（SVG 内联，自适应深浅主题） |
| `assets/favicon.ico` | 浏览器标签页图标 |
| `assets/about.webp` | 关于页 3:2 形象图（可替换为照片/插画） |
| `assets/background.webp` | 首页固定背景图（可替换） |

### config.json 字段说明

| 字段 | 说明 |
| --- | --- |
| `studioName` / `slogan` / `heroTags` | 工作室名、标语、首页眉标 |
| `brandName` / `footerName` | 顶栏 / 页脚名称，三种写法：省略或 `"{name}"` 跟随 `studioName`；普通字符串为自定义文字（支持 `{name}` 占位符）；`{ "image": "assets/brand.svg", "alt": "NekoHome", "height": 32 }` 用图片替代文字（svg / webp / png / jpg / gif / avif，本地路径、远程 URL 或 data URI 均可；`alt` 默认取 `studioName`，`height` 单位 px，省略时跟随原字号；加载失败自动退回文字）。其中 **SVG 会 fetch 后内联 `<svg>` 注入**，因此可以继承页面主题变量（`--text` / `--accent`），跟随顶栏深浅主题切换；位图仍用 `<img>` |
| `hero.titleMinPx` / `titleVw` / `titleMaxPx` | 首页主标题字号 clamp() 三段：最小值、随视口缩放比例、最大值 |
| `copyright` | 版权文本模板，`{year}` 和 `{name}` 会自动替换为当前年份与工作室名 |
| `about.title` / `about.paragraphs` / `about.tags` | 关于页标题、段落数组和标签数组 |
| `products.title` / `products.description` | 作品区标题与说明 |
| `join.title` / `join.description` | 参与与交流区标题与说明 |
| `contacts[]` | 通用联系与社区渠道数组，每项支持 `label`（名称）、`value`（展示值，等宽字体）、`copy`（待复制文本）、`copyLabel`（复制按钮文案，默认「复制」）、`url`（绝对 HTTP(S) 地址）、`action`（外链按钮文案，默认「前往访问」）、`note`（补充说明）、`primary`（是否使用主按钮样式）；空数组隐藏列表 |
| `icp` | 备案号，留空不展示 |
| `background` | 首页固定背景图路径 |
| `mask.hero` / `mask.panel` | 首页遮罩强度（0~1，默认 0.35）/ 其它页面底板不透明度（0~1，默认 1） |
| `aboutImage` | 关于页 3:2 形象图路径 |
| `scroll.lerp` | 惯性系数（0~1，越小越"糯"，默认 0.1） |
| `scroll.wheelMultiplier` | 滚轮速度倍率 |
| `scroll.anchorDuration` | 导航锚点跳转动画时长（秒） |

> SVG 名称的书写约定：内联后它属于页面 DOM，颜色请用页面变量（`.fg { fill: var(--text) }`、`.accent { fill: var(--accent) }`）或 `currentColor`，深色/浅色主题切换会自动生效；若在 `<img>` 里引用 SVG，CSS 变量进不去，只会使用兜底色。跨域 SVG 需要对方允许 CORS，否则自动退回文字。

字标可同时设置正整数 `width` 和 `height` 预留宽高比。当前默认字标是 [logo-title.svg](assets/logo-title.svg)。自行更换字标时同步更新 `brandName` 和 `footerName` 的图片路径与尺寸。

联系与社区渠道示例：

```json
{
  "contacts": [
    { "label": "GitHub", "value": "NekoHome-Studio", "url": "https://github.com/NekoHome-Studio", "action": "访问主页" },
    { "label": "QQ 群", "value": "1061239204", "copy": "1061239204", "url": "https://qm.qq.com/q/V5EGhg15S0", "action": "加入群聊" },
    { "label": "邮箱", "value": "hi@nekohome.dev", "copy": "hi@nekohome.dev" }
  ]
}
```

## 技术说明

- Bootstrap 5.3 CSS（本地 `vendor/bootstrap/bootstrap.min.css`，仅使用网格与少量工具类，不引入 Bootstrap JS）+ 原生 CSS/JS，无构建步骤
- 深浅主题基于 `data-bs-theme` + CSS 变量切换
- GitHub API 匿名请求通常限 60 次/小时/IP。同一页面合并重复请求，同源 `localStorage` 按仓库缓存成功结果 10 分钟。到期后下次打开才重新请求；遇到限流或网络中断时会标出上次缓存。禁用存储时仍可请求，不保证跨刷新复用。不同端口、浏览器和访客不共享缓存。
- `index.html` 静态提供标题、描述、作者、robots、Twitter Card 和相对路径 canonical（`./`）。部署到固定域名后，可将 canonical 改为正式绝对 URL。
- 支持 `prefers-reduced-motion`、首个 Tab 跳至正文、原生键盘锚点和当前导航状态朗读。

## 自测

`node --test` 运行数据与字标单测（建议 Node.js 22+）。可选的浏览器自测使用已安装的 Edge 和 `playwright-core`，模拟本地文件与 GitHub 响应，不消耗 API 配额。以下 PowerShell 命令不会给站点添加运行时依赖：

```powershell
$tools = Join-Path $env:TEMP 'nekohome-browser-check'
npm install --prefix $tools --ignore-scripts playwright-core
$env:NODE_PATH = Join-Path $tools 'node_modules'
node scripts/check-browser.cjs
```

检查项包括 320–1440px 的 11 种断点视口、1024×1366 平板竖屏、两种动效偏好、键盘焦点与主题切换、图片尺寸、示例回退、缓存命中、存储不可用和自定义社交入口。

## 目录结构

```
├── LICENSE             # MIT 许可证
├── index.html          # 页面结构
├── css/style.css       # 全部样式（双主题变量 + Manrope @font-face）
├── js/app.js           # 页面渲染、主题、导航与交互
├── js/site-data.js     # 配置回退、GitHub API 和缓存
├── js/brand-name.js    # 顶栏 / 页脚名称解析与渲染（文字 / 跟随 studioName / 位图 / SVG 内联，可测）
├── tests/              # 数据加载、缓存、名称解析与渲染（node --test）
├── scripts/check-browser.cjs  # 可选的浏览器自测
├── data/
│   ├── config.json     # 站点配置
│   └── repos.json      # 仓库列表
├── assets/
│   ├── fonts/          # Manrope latin 600 WOFF2 + SIL OFL 1.1 许可证
│   └── …               # 字标 SVG / favicon / 形象图 / 背景图
└── vendor/
    ├── bootstrap/      # Bootstrap 5.3.3 CSS 本地副本
    └── lenis/          # Lenis 惯性平滑滚动本地副本
```

## 使用到的三方组件

**[Lenis](https://github.com/darkroomengineering/lenis)**: MIT License

**Bootstrap**: MIT License

**Manrope SemiBold**: [License](assets/fonts/OFL.txt)

**默认背景图片**: [原始出处](https://www.pixiv.net/artworks/72916889)。侵权请联系删除

以上所列组件不包含在本仓库许可内

## License

[MIT License](LICENSE)
