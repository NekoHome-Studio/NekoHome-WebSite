# NekoHome-WebSite

纯前端单页应用（SPA），零构建、零依赖安装，开箱即用。

## 功能特性

- **首页**：左对齐极简大字工作室名（本地 Manrope 600 字体）+ 明确的「看看作品」入口；滚动时大字缩小、上移并渐隐（CTA 按钮在动画区域之外，保持稳定可点）；底部滚动提示；固定背景 + 微遮罩，滚动时被后续页面自然遮住
- **关于**：左侧简介文字（无卡片盒），右侧 4:3 配图；标签为轻量纯文字（间隔号分隔，非胶囊）
- **作品**：按配置顺序展示 GitHub 仓库名、简介、Star / Fork 数、主语言、话题、更新时间和项目主页。仓库和项目主页可分别通过键盘访问。
- **加入**：参与方式、可配置的社交链接，以及可选的 QQ 群号复制和加群入口。
- **页脚**：Logo + 可配置名称（文字 / 跟随工作室名 / 图片）、4 个页面跳转、ICP 备案号
- **全局**：顶栏滑动指示器随当前页顺畅移动、各页面收敛的进场动画
- **滚动**：Lenis 惯性平滑滚动，内容驱动、无整屏吸附；降级时回退原生平滑滚动
- **主题**：暖白（墨色文字）/ 炭灰双主题，克制的蓝色点缀，深浅色切换（顶栏按钮），默认跟随系统，选择记忆在 localStorage
- **背景**：固定背景图（`assets/background.webp`，由 ffmpeg 自 jpg 转换）+ 微遮罩；首页另有一层极淡的细线网格（间距 64px、线透明度 .06、径向渐隐、不拦截点击）；无光晕、无玻璃拟态、无渐变文字
- **字体**：首页主标题使用本地托管的 Manrope SemiBold（latin 子集 WOFF2，来自官方 Google Fonts 分发，SIL OFL 1.1 许可证文本见 `assets/fonts/OFL.txt`），无远程运行时依赖

## 本地运行

在项目根目录启动静态服务器（不能直接双击 `file://` 打开站点）。首次预览无需复制配置：

```bash
# 任选一种
python -m http.server 8000
npx serve .
```

然后访问 http://127.0.0.1:8000/

## 自定义配置

站点配置和作品列表分别优先读取 `data/config.json`、`data/repos.json`。文件缺失（HTTP 404）时，自动读取同目录对应的 `.example.json`。其他 HTTP 错误和 JSON 格式错误不会被示例掩盖。静态服务器应对缺失的 JSON 返回 404，不要重写成 HTML 首页。

要自定义时，只复制尚未创建的文件，例如：

```bash
cp -n data/config.example.json data/config.json
cp -n data/repos.example.json data/repos.json
```

这两个本地文件被 Git 忽略，自定义部署时需单独上传。**所有部署到静态站点的 JSON 都对访客公开**，不要放入令牌或其他秘密。


| 文件 | 内容 |
| --- | --- |
| `data/config.json` / `data/config.example.json` | 工作室信息、社交链接、字号、版权、QQ/ICP 和滚动参数 |
| `data/repos.json` / `data/repos.example.json` | 仓库链接数组，例如 `["https://github.com/NekoHome-Studio/NekoHome-WebSite"]` |
| `assets/logo.webp` | Logo 图（顶栏 / 页脚共用，路径可在 config.json 分开改） |
| `assets/about.webp` | 关于页 4:3 形象图（可替换为照片/插画） |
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
| `join.title` / `join.description` | 参与区标题与说明 |
| `socialLinks` | 按顺序显示 `{ "label": "链接名", "url": "https://…" }`，只接受绝对 HTTP(S) 地址；空数组隐藏入口 |
| `qqGroup` / `qqJoinUrl` / `icp` | 群号与复制按钮、加群链接、备案号分别按需显示；留空不展示 |
| `background` | 首页固定背景图路径 |
| `mask.hero` / `mask.panel` | 首页遮罩强度（0~1，默认 0.35）/ 其它页面背景强度（0~1，默认 0.7，即 70% 半透明） |
| `topLogo` / `footerLogo` | 顶栏 / 页脚图标路径（分开可配） |
| `aboutImage` | 关于页 4:3 形象图路径 |
| `scroll.lerp` | 惯性系数（0~1，越小越"糯"，默认 0.1） |
| `scroll.wheelMultiplier` | 滚轮速度倍率 |
| `scroll.anchorDuration` | 导航锚点跳转动画时长（秒） |
| `join.cards[]` | 加入页理由条目，每项仅 `title` + `text` 两个字段 |

> SVG 名称的书写约定：内联后它属于页面 DOM，颜色请用页面变量（`.fg { fill: var(--text) }`、`.accent { fill: var(--accent) }`）或 `currentColor`，深色/浅色主题切换会自动生效；若在 `<img>` 里引用 SVG，CSS 变量进不去，只会使用兜底色。跨域 SVG 需要对方允许 CORS，否则自动退回文字。

字标可同时设置正整数 `width` 和 `height` 预留宽高比。当前默认的 02 圆体猫尾字标是 [hearth-tail.svg](assets/wordmarks/hearth-tail.svg)。自行更换字标时同步更新 `brandName` 和 `footerName` 的图片路径与尺寸。

社交链接示例（后两项仅示范格式，发布前换成真实地址或移除）：

```json
{
  "socialLinks": [
    { "label": "GitHub 组织主页", "url": "https://github.com/NekoHome-Studio" },
    { "label": "哔哩哔哩", "url": "https://space.bilibili.com/你的UID" },
    { "label": "博客", "url": "https://blog.example.org/" }
  ]
}
```

## 技术说明

- Bootstrap 5.3（本地 `vendor/`，仅使用网格与少量工具类）+ 原生 CSS/JS，无构建步骤
- 深浅主题基于 `data-bs-theme` + CSS 变量切换
- GitHub API 匿名请求通常限 60 次/小时/IP。同一页面合并重复请求，同源 `localStorage` 按仓库缓存成功结果 10 分钟。到期后下次打开才重新请求；遇到限流或网络中断时会标出上次缓存。禁用存储时仍可请求，不保证跨刷新复用。不同端口、浏览器和访客不共享缓存。
- `index.html` 静态提供标题、描述、作者、robots、Twitter Card 和相对路径 canonical（`./`）。部署到固定域名后，可将 canonical 改为正式绝对 URL。
- 首页网格仅使用 CSS。支持 `prefers-reduced-motion`、首个 Tab 跳至正文、原生键盘锚点和当前导航状态朗读。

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
│   ├── config.example.json  # 默认站点配置
│   └── repos.example.json   # 默认仓库列表
├── assets/
│   ├── fonts/          # Manrope latin 600 WOFF2 + SIL OFL 1.1 许可证
│   └── …               # Logo / 形象图占位 / 背景图 webp
└── vendor/
    ├── bootstrap/      # Bootstrap 5.3.3 本地副本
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
