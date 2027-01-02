# NekoHome-WebSite

NekoHome 独立开源工作室官方网站。纯前端静态单页站点，零构建步骤、无外部运行时依赖，通过 JSON 配置即可维护全部内容。

## 概览

- **海报式首屏**：底边落版排布工作室字标、标语与入口，完整保留中上方的固定背景画面；滚动时文字轻柔上移渐隐，操作按钮保持稳定可点。
- **纯净正文画布**：关于我们（文图 3:2 排布）、开源项目（横向展陈目录，自动拉取 GitHub 仓库信息并在限流/失败时提供重试与直达入口）、参与与交流（通用 `contacts` 渠道清单，支持展示值、一键复制与外链）。
- **天青瓷双主题**：深靛墨 / 纯净月白两套不透明实底配色，默认跟随系统主题，支持顶栏切换并记忆于 `localStorage`；首屏夜景区在浅色模式下仍维持浅色前景以确保对比度。
- **交互与无障碍**：Lenis 惯性平滑滚动（降级时自动回退原生平滑滚动）、顶栏底部细线指示器、全宽断点自适应（`320px–1920px+`），支持 `prefers-reduced-motion`、跳转正文链接与完整键盘焦点流。

## 快速开始

站点依赖 `fetch` 读取本地 JSON 与 SVG，请通过 HTTP 服务访问（不可直接双击 `file://` 打开）：

```bash
# 任选其一
python -m http.server 8000
npx serve .
```

启动后访问 <http://127.0.0.1:8000/>。

部署时直接将仓库作为静态文件托管至 GitHub Pages、Cloudflare Pages 或任意 Web 服务器即可；绑定正式域名后，建议同步更新 `index.html` 中的 `<link rel="canonical">`。

## 站点配置

内容与作品分别由 `data/config.json` 和 `data/repos.json` 驱动（若请求返回 `404`，会尝试回退同目录的 `.example.json`；其他 HTTP 或 JSON 错误会直接提示）。

> 注意：静态站点中的所有 JSON 文件均对访客公开，请勿写入任何令牌或敏感信息。

修改 `data/config.json` 后，可运行同步脚本将最新文案、联系方式与备案号写入 `index.html` 的静态默认值（利于 SEO 与首屏无 JS 兜底）：

```bash
node scripts/sync-html.cjs          # 同步并写回 index.html
node scripts/sync-html.cjs --check  # 仅校验是否已同步
```

### 核心资源

| 路径 | 用途 |
| --- | --- |
| `data/config.json` | 站点文案、品牌字标、联系方式、主题遮罩与滚动参数 |
| `data/repos.json` | GitHub 仓库链接数组，按顺序展示 |
| `assets/logo-title.svg` | 默认横向字标（内联 SVG，自动继承深浅主题色） |
| `assets/logo-stacked.svg` | 堆叠版 SVG 图标（用于站点 `favicon`） |
| `assets/favicon.ico` | 多分辨率兼容图标 |
| `assets/about.webp` | 「关于我们」3:2 形象图 |
| `assets/background.webp` | 首屏固定背景图 |

### `data/config.json` 字段速查

| 字段 | 说明 |
| --- | --- |
| `studioName` / `brandName` / `footerName` | 工作室名，以及顶栏与页脚名称（支持文字、位图或内联 SVG，详见下方说明） |
| `heroTags` / `slogan` / `hero` | 首屏眉标、标语，以及主标题 `clamp()` 三段字号（`titleMinPx` / `titleVw` / `titleMaxPx`） |
| `about` / `aboutImage` | 关于区标题、正文段落数组、轻量标签数组，以及 3:2 形象图路径 |
| `products.title` / `description` | 开源项目区标题与简介 |
| `join.title` / `description` | 参与与交流区标题与简介 |
| `contacts[]` | 通用联系与社区渠道列表（详见下方示例），为空时自动隐藏 |
| `copyright` / `icp` | 页脚版权模板（自动替换 `{year}` 与 `{name}`）与备案号（留空自动隐藏） |
| `background` / `mask` | 首屏固定背景图路径，以及首屏遮罩强度（`mask.hero`，默认 `0.35`）与正文底板不透明度（`mask.panel`，默认 `1`） |
| `scroll.lerp` / `wheelMultiplier` / `anchorDuration` | Lenis 惯性系数、滚轮倍率与锚点滚动时长（秒） |

### 品牌名称写法（`brandName` / `footerName`）

支持三种写法（首屏主标题复用 `brandName` 的内容，但忽略其固定高度）：

1. **跟随工作室名**：省略字段或写 `"{name}"`。
2. **自定义文字**：任意字符串，支持 `{name}` 占位符，例如 `"{name} 工作室"`。
3. **图片或内联 SVG**：
   ```json
   { "image": "assets/logo-title.svg", "alt": "NekoHome", "width": 136, "height": 28 }
   ```
   - `.svg` 会经 `fetch` 读取并内联为页面 `<svg>`（自动重写内部 `id` 避免冲突），从而继承 CSS 变量（`--text` / `--accent`）并随深浅主题实时切换；跨域 SVG 需服务端开启 CORS，否则自动退回文字。
   - 位图（`webp` / `png` / `jpg` 等）使用 `<img>` 渲染，建议同时填写正整数 `width` 与 `height` 预留比例；加载失败时自动退回文字。

### 通用联系渠道（`contacts`）

每项均按需组合，支持 `label`（名称）、`value`（展示值，等宽字体）、`copy`（点击复制的文本）、`copyLabel`（复制按钮文案，默认「复制」）、`url`（仅接受绝对 `http(s)` 地址）、`action`（外链按钮文案，默认「前往访问」）、`note`（补充说明）和 `primary`（是否使用主按钮样式）：

```json
{
  "contacts": [
    {
      "label": "GitHub",
      "value": "NekoHome-Studio",
      "url": "https://github.com/NekoHome-Studio",
      "action": "访问主页"
    },
    {
      "label": "QQ 群",
      "value": "1061239204",
      "copy": "1061239204",
      "url": "https://qm.qq.com/q/V5EGhg15S0",
      "action": "加入群聊"
    },
    {
      "label": "邮箱",
      "value": "hi@nekohome.dev",
      "copy": "hi@nekohome.dev"
    }
  ]
}
```

## 目录结构

```text
├── index.html                   # 页面结构与首屏防闪烁主题脚本
├── css/style.css                # 全部样式、双主题变量与本地字体声明
├── js/
│   ├── app.js                   # 页面渲染、主题切换、导航指示器与交互
│   ├── brand-name.js            # 品牌名称解析与 SVG 内联渲染（含单测）
│   └── site-data.js             # 配置加载、URL 校验、GitHub API 与缓存
├── data/
│   ├── config.json              # 站点配置
│   └── repos.json               # 公开仓库列表
├── assets/
│   ├── fonts/                   # Manrope SemiBold (WOFF2) 与 OFL 许可证
│   ├── wordmarks/               # 组织头像等衍生品牌素材
│   ├── logo-title.svg           # 横向内联字标
│   ├── logo-stacked.svg         # 堆叠图标
│   ├── favicon.ico              # 站点图标
│   ├── about.webp               # 关于区形象图
│   └── background.webp          # 首屏背景图
├── vendor/
│   ├── bootstrap/               # Bootstrap 5.3.3 CSS 本地副本（仅用网格与少量工具类）
│   └── lenis/                   # Lenis 平滑滚动本地副本
├── tests/                       # Node 原生单元测试
├── scripts/
│   ├── sync-html.cjs            # 将 data/config.json 同步至 index.html 默认值
│   └── check-browser.cjs        # 可选的本地浏览器端到端自测脚本
└── LICENSE                      # MIT 许可证
```

## 缓存策略与测试

- **GitHub API 缓存**：匿名 API 通常限制 `60 次/小时/IP`。同一页面会合并同仓库的并发请求，并在同源 `localStorage` 中缓存成功结果 10 分钟；缓存过期后若遇到限流或断网会自动回退展示上次缓存并标明状态，存储被禁用时仍可正常请求。
- **单元测试**（建议 Node.js 22+）：
  ```bash
  node --test
  ```
- **可选浏览器自测**：使用本机 Edge 与临时安装的 `playwright-core` 模拟本地文件与 GitHub 响应（不消耗外网 API 配额，不向仓库引入依赖），覆盖 `320px–1440px` 11 种断点视口、平板竖屏、键盘焦点流、主题切换、缓存命中与自定义渠道配置：
  ```powershell
  $tools = Join-Path $env:TEMP 'nekohome-browser-check'
  npm install --prefix $tools --ignore-scripts playwright-core
  $env:NODE_PATH = Join-Path $tools 'node_modules'
  node scripts/check-browser.cjs
  ```

## 第三方组件与素材

以下组件与素材不包含在本仓库 MIT 许可范围内：

- **[Lenis](https://github.com/darkroomengineering/lenis)** — MIT License
- **[Bootstrap](https://getbootstrap.com/)** — MIT License
- **Manrope SemiBold** — [SIL OFL 1.1](assets/fonts/OFL.txt)
- **默认背景图片** — [原始出处](https://www.pixiv.net/artworks/72916889)（侵权请联系删除）

## License

[MIT License](LICENSE)
