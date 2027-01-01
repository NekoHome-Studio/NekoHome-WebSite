/* ============================================================
   NekoHome 工作室 · app.js
   主题切换 / 配置加载 / 导航指示器 / 首页轻视差 / GitHub 解析 / 复制
   ============================================================ */

"use strict";

/* ---------- 工具 ---------- */
const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[ch]));
const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Toast 提示 ---------- */
let toastTimer = null;
function showToast(msg) {
  const toast = $("#toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

/* ---------- 深浅色主题切换 ---------- */
const THEME_KEY = "neko-theme";
const THEME_COLORS = { dark: "#11151c", light: "#f6f7f8" };
let themeTimer = null;

function syncThemeColor(theme) {
  const meta = $('meta[name="theme-color"]');
  if (meta && THEME_COLORS[theme]) meta.setAttribute("content", THEME_COLORS[theme]);
}

function applyTheme(theme, animate = true, persist = true) {
  const root = document.documentElement;
  if (animate && !reduceMotion) {
    root.classList.add("theme-anim");
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove("theme-anim"), 500);
  }
  root.setAttribute("data-bs-theme", theme);
  syncThemeColor(theme);
  if (persist) {
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* 隐私模式下忽略 */ }
  }
}

function initTheme() {
  syncThemeColor(document.documentElement.getAttribute("data-bs-theme"));
  $("#theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-bs-theme") === "dark" ? "light" : "dark";
    applyTheme(next, true, true);
    showToast(next === "dark" ? "已切换为深色模式" : "已切换为浅色模式");
  });
  // 用户未手动选择过主题时，持续跟随系统变化（不写入 localStorage）
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", e => {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch { /* 忽略 */ }
    if (saved !== "light" && saved !== "dark") {
      applyTheme(e.matches ? "dark" : "light", true, false);
    }
  });
}

/* ---------- 站点配置（data/config.json） ---------- */
const { loadJson, fetchRepo, httpUrl } = window.NekoData;

function applyContacts(cfg) {
  const list = $("#contact-list");
  if (list) {
    list.replaceChildren();
    const contacts = Array.isArray(cfg.contacts) ? cfg.contacts : [];
    for (const item of contacts) {
      if (!item || typeof item !== "object") continue;
      const label = typeof item.label === "string" ? item.label.trim() : "";
      const value = typeof item.value === "string" ? item.value.trim() : "";
      const copy = typeof item.copy === "string" ? item.copy.trim() : "";
      const copyLabel = typeof item.copyLabel === "string" && item.copyLabel.trim() ? item.copyLabel.trim() : "复制";
      const url = httpUrl(item.url);
      const action = typeof item.action === "string" && item.action.trim() ? item.action.trim() : "前往访问";
      const note = typeof item.note === "string" ? item.note.trim() : "";
      if (!label && !value) continue;
      if (!url && !value && !copy) continue;

      const li = document.createElement("li");
      li.className = "contact-item";

      const main = document.createElement("div");
      main.className = "contact-main";
      if (label) {
        const s = document.createElement("span");
        s.className = "contact-label";
        s.textContent = label;
        main.append(s);
      }
      if (value) {
        const v = document.createElement("span");
        v.className = "contact-value";
        v.textContent = value;
        main.append(v);
      }
      if (note) {
        const p = document.createElement("p");
        p.className = "contact-note";
        p.textContent = note;
        main.append(p);
      }
      li.append(main);

      if (copy || url) {
        const actions = document.createElement("div");
        actions.className = "contact-actions";
        if (copy) {
          const btn = document.createElement("button");
          btn.className = "btn-ghost btn-sm";
          btn.type = "button";
          btn.dataset.copy = copy;
          btn.dataset.copyName = label || "内容";
          btn.textContent = copyLabel;
          actions.append(btn);
        }
        if (url) {
          const a = document.createElement("a");
          a.className = item.primary ? "btn-primary btn-sm" : "btn-ghost btn-sm";
          a.href = url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.textContent = `${action} ↗`;
          actions.append(a);
        }
        li.append(actions);
      }

      list.append(li);
    }
    list.hidden = !list.childElementCount;
  }

  const icp = $("#icp-link");
  icp.textContent = String(cfg.icp ?? "").trim();
  icp.hidden = !icp.textContent;
}

/* ---------- 顶栏 / 页脚 / 首页主标题名称（跟随 studioName / 自定义文字 / 图片） ----------
   解析与 DOM 写入都在 js/brand-name.js（纯函数 + fake DOM 单测），这里只负责取配置。 */
function applyNameConfig(cfg) {
  const api = window.NekoBrandName;
  const tasks = [];
  const renderInto = (el, key, keepHeight) => {
    const raw = getPath(cfg, key);
    if (!api) {
      // brand-name.js 未加载时的降级：仅支持文字写法
      if (typeof raw === "string" && raw.trim()) {
        el.textContent = raw.split("{name}").join(cfg.studioName || "");
      }
      return;
    }
    const resolved = api.resolve(raw, cfg.studioName);
    const target = keepHeight ? resolved : { ...resolved, height: null };
    const ret = api.render(el, target, cfg.studioName);
    if (ret && typeof ret.then === "function") tasks.push(ret);
  };
  $$("[data-name-cfg]").forEach(el => renderInto(el, el.dataset.nameCfg, true));
  $$("[data-hero-name]").forEach(el => renderInto(el, el.dataset.heroName, false));
  return Promise.all(tasks);
}

function applyConfig(cfg) {
  if (!cfg) return Promise.resolve();
  $$("[data-cfg]").forEach(el => {
    const v = getPath(cfg, el.dataset.cfg);
    if (typeof v === "string") el.textContent = v;
  });
  $$("[data-cfg-list]").forEach(el => {
    const v = getPath(cfg, el.dataset.cfgList);
    if (Array.isArray(v)) el.innerHTML = v.map(p => `<p>${esc(p)}</p>`).join("");
  });
  $$("[data-cfg-tags]").forEach(el => {
    const v = getPath(cfg, el.dataset.cfgTags);
    if (Array.isArray(v)) el.innerHTML = v.map(t => `<li>${esc(t)}</li>`).join("");
  });
  const nameReady = applyNameConfig(cfg);
  applyContacts(cfg);
  if (cfg.studioName) {
    document.title = cfg.slogan ? `${cfg.studioName} · ${cfg.slogan}` : cfg.studioName;
    $(".brand").setAttribute("aria-label", `${cfg.studioName} 首页`);
    $(".footer-brand")?.setAttribute("aria-label", `${cfg.studioName} 回到顶部`);
  }

  // 背景图路径与遮罩强度（首页 / 其它页分开可调，0~1）
  // 注意：Chromium 按「使用变量的样式表」解析变量内相对 url()，必须先转绝对路径
  const rootEl = document.documentElement;
  if (typeof cfg.background === "string" && cfg.background) {
    const abs = new URL(cfg.background, document.baseURI).href;
    rootEl.style.setProperty("--bg-image", `url("${abs}")`);
  }
  if (cfg.mask) {
    if (typeof cfg.mask.hero === "number") rootEl.style.setProperty("--mask-hero-op", String(cfg.mask.hero));
    if (typeof cfg.mask.panel === "number") rootEl.style.setProperty("--panel-op", String(cfg.mask.panel));
  }

  // 图片路径（顶栏 / 页脚图标分离可配）
  $$("[data-cfg-src]").forEach(el => {
    const v = getPath(cfg, el.dataset.cfgSrc);
    if (typeof v === "string") el.src = v;
  });

  // 首页主标题字号（clamp 三段：最小值 / 视口比例 / 最大值）
  if (cfg.hero) {
    const h = cfg.hero;
    const clamp = `clamp(${h.titleMinPx ?? 44}px, ${h.titleVw ?? 10}vw, ${h.titleMaxPx ?? 100}px)`;
    document.documentElement.style.setProperty("--hero-title-size", clamp);
  }

  // 版权声明模板：{year} / {name} 占位符自动替换
  if (typeof cfg.copyright === "string") {
    const text = cfg.copyright
      .split("{year}").join(String(new Date().getFullYear()))
      .split("{name}").join(cfg.studioName || "");
    $$('[data-cfg="copyright"]').forEach(el => (el.textContent = text));
  }
  return nameReady;
}

/* ---------- 顶栏滑动指示器 & 当前页高亮 ---------- */
const topbar = $("#topbar");
const navLinks = $$(".nav-link");
const indicator = $(".nav-indicator");
const navSections = navLinks.map(l => $(l.getAttribute("href")));

function moveIndicator(link) {
  if (!link) return;
  const style = getComputedStyle(link);
  const pl = parseFloat(style.paddingLeft) || 0;
  const pr = parseFloat(style.paddingRight) || 0;
  indicator.style.left = (link.offsetLeft + pl) + "px";
  indicator.style.width = Math.max(0, link.offsetWidth - pl - pr) + "px";
  indicator.style.opacity = "1";
}

function setActive(id) {
  const link = navLinks.find(l => l.getAttribute("href") === "#" + id);
  if (!link || link.classList.contains("is-active")) return;
  navLinks.forEach(l => {
    l.classList.toggle("is-active", l === link);
    if (l === link) l.setAttribute("aria-current", "location");
    else l.removeAttribute("aria-current");
  });
  moveIndicator(link);
}

function updateActive() {
  // 竖屏可能同时容纳多个区块。聚焦区块的标题仍在屏内时，不让中点覆盖锚点。
  const focused = document.activeElement?.closest("main > section");
  const heading = focused?.querySelector("h1, h2");
  if (heading) {
    const title = heading.getBoundingClientRect();
    if (title.bottom > topbar.offsetHeight && title.top < window.innerHeight) {
      setActive(focused.id);
      return;
    }
  }
  const mid = window.scrollY + window.innerHeight / 2;
  let current = navSections[0].id;
  for (const sec of navSections) {
    if (sec.offsetTop <= mid) current = sec.id;
  }
  setActive(current);
}

function initNav() {
  const reposition = () => moveIndicator($(".nav-link.is-active"));
  // 两个锚点可能落在同一个滚动位置，此时浏览器不会再发 scroll。
  $("main").addEventListener("focusin", updateActive);
  window.addEventListener("resize", () => { updateActive(); reposition(); });
  window.addEventListener("load", reposition);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(reposition);
  reposition();
}

/* ---------- 首页大字轻视差 & 顶栏延后染色 ----------
   文字区随滚动轻柔上移、微缩、渐隐（CTA 不受影响）；
   顶栏在滚近正文区域或接近大标题时染色并浮现顶栏字标。 */
function initParallax() {
  const heroInner = $(".hero-inner");
  const heroTitle = $(".hero-title");
  let ticking = false;

  function frame() {
    const y = window.scrollY;
    const vh = window.innerHeight || 1;
    if (!reduceMotion) {
      const p = Math.min(Math.max(y / vh, 0), 1);
      heroInner.style.transform = `translate3d(0, ${(-y * 0.24).toFixed(1)}px, 0) scale(${(1 - p * 0.14).toFixed(3)})`;
      heroInner.style.opacity = Math.max(0, 1 - p * 1.15).toFixed(3);
    }
    const titleTop = heroTitle.getBoundingClientRect().top;
    topbar.classList.toggle("scrolled", y > 4 && (titleTop <= topbar.offsetHeight + 56 || y >= vh * 0.42));
    updateActive();
    ticking = false;
  }

  const schedule = () => {
    if (!ticking) { ticking = true; requestAnimationFrame(frame); }
  };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  frame();
}

/* ---------- 惯性平滑滚动（Lenis，无整屏吸附） ----------
   - 滚轮带惯性；触摸保持原生（移动端自带惯性）
   - 内容驱动的页面不做整屏吸附，滚到哪停哪
   - 降级：Lenis 未加载 / 用户偏好减少动效 → 原生平滑滚动 */
function initSmoothScroll(cfg) {
  // 滚动手感参数：config.json 的 scroll 段优先，缺项用默认值兜底
  const sc = Object.assign({
    lerp: 0.1,             // 惯性系数（0~1，越小越"糯"）
    wheelMultiplier: 1,    // 滚轮速度倍率
    anchorDuration: 1.15   // 导航锚点跳转时长（秒）
  }, (cfg && cfg.scroll) || {});

  if (reduceMotion || typeof Lenis === "undefined") {
    document.documentElement.classList.add("native-scroll");
    return;
  }

  const lenis = new Lenis({ lerp: sc.lerp, wheelMultiplier: sc.wheelMultiplier });

  function raf(time) {
    lenis.raf(time);
    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);

  // 锚点跳转交给 Lenis，保证惯性滚动体验一致
  $$('a[href^="#"]').forEach(a => {
    a.addEventListener("click", e => {
      // 键盘和辅助技术触发的原生锚点会同时移动焦点和 Tab 起点。
      if (!e.detail || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const hash = a.getAttribute("href");
      if (hash.length < 2) return;
      const el = $(hash);
      if (!el) return;
      e.preventDefault();
      lenis.scrollTo(el, {
        offset: el.id === "home" ? 0 : -topbar.offsetHeight,
        duration: sc.anchorDuration,
        easing: t => 1 - Math.pow(1 - t, 4)
      });
    });
  });
}

/* ---------- 各页面进场动画 ---------- */
function initReveal() {

  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add("in-view"); io.unobserve(e.target); }
    }
  }, { threshold: 0.15 });
  $$(".reveal").forEach(el => io.observe(el));
}

/* ---------- 作品页：读取 data/repos.json，经 GitHub API 解析仓库 ---------- */
const ICONS = {
  book: '<svg class="repo-book" viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.875-1.75a.25.25 0 0 0-.25-.25h-8a.25.25 0 0 0-.25.25V6.5h8.5V.75Z"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg>',
  fork: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="4" cy="3" r="1.8" fill="currentColor" stroke="none"/><circle cx="4" cy="13" r="1.8" fill="currentColor" stroke="none"/><circle cx="12" cy="13" r="1.8" fill="currentColor" stroke="none"/><path d="M4 4.8v4.4M4 9.2c0 2.2 8-1.1 8 1.8v.9"/></svg>'
};

const fmtNum = n => (n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n));

function repoCard(r, rawUrl) {
  if (r.error) {
    const safeUrl = httpUrl(rawUrl);
    const repoSlug = safeUrl.match(/^https?:\/\/github\.com\/([a-z0-9-]+\/[\w.-]+)/i)?.[1]?.replace(/\.git$/i, "");
    return `<div class="repo-card repo-error">
      <div class="repo-main">
        <strong>${repoSlug ? esc(repoSlug) : "加载失败"}</strong>
        <p>${esc(r.error)}</p>
      </div>
      <div class="repo-aside">
        <div class="repo-error-actions">
          <button class="btn-ghost btn-sm" type="button" data-retry>重试</button>
          ${safeUrl ? `<a class="repo-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">前往 GitHub ↗</a>` : ""}
        </div>
      </div>
    </div>`;
  }
  const topics = r.topics.map(t => `<li>#${esc(t)}</li>`).join("");
  const updated = r.updated_at
    ? `<time datetime="${esc(r.updated_at)}">更新于 ${new Date(r.updated_at).toLocaleDateString("zh-CN")}</time>` : "";
  const meta = [
    r.language && `<span>${esc(r.language)}</span>`, updated,
    r.stale && "<span>上次缓存</span>"
  ].filter(Boolean).join("");
  return `<article class="repo-card">
    <div class="repo-main">
      <h3 class="repo-head">${ICONS.book}<a class="repo-name" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.name)}</a></h3>
      <p class="repo-desc">${esc(r.desc)}</p>
      ${topics ? `<ul class="repo-topics" aria-label="仓库话题">${topics}</ul>` : ""}
    </div>
    <div class="repo-aside">
      ${meta ? `<div class="repo-meta">${meta}</div>` : ""}
      <div class="repo-foot">
        <span class="repo-stat">${ICONS.star}<span class="visually-hidden">Star </span>${fmtNum(r.stars)}</span>
        <span class="repo-stat">${ICONS.fork}<span class="visually-hidden">Fork </span>${fmtNum(r.forks)}</span>
        ${r.homepage ? `<a class="repo-link" href="${esc(r.homepage)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(r.name)} 项目主页">项目主页 ↗</a>` : ""}
      </div>
    </div>
  </article>`;
}

function errorCard(title, msg, retry) {
  return `<div class="repo-card repo-error">
    <div class="repo-main"><strong>${esc(title)}</strong><p>${esc(msg)}</p></div>
    ${retry ? '<div class="repo-aside"><div class="repo-error-actions"><button class="btn-ghost btn-sm" type="button" data-retry>重试</button></div></div>' : ""}
  </div>`;
}

function skeletons(n) {
  return Array.from({ length: n }, () => `<div class="repo-card skeleton" aria-hidden="true">
    <div class="repo-main">
      <div class="sk sk-title"></div>
      <div class="sk sk-line"></div>
    </div>
    <div class="repo-aside">
      <div class="sk sk-foot"></div>
    </div>
  </div>`).join("");
}

async function loadRepos() {
  const grid = $("#repo-grid");
  let urls;
  try {
    urls = await loadJson("repos");
  } catch {
    grid.innerHTML = errorCard("无法读取作品列表", "请通过 HTTP 服务访问，并检查仓库列表文件及 JSON 格式。", true);
    return;
  }
  if (!Array.isArray(urls) || urls.length === 0) {
    grid.innerHTML = errorCard("暂无作品", "请在 data/repos.json 中添加 GitHub 仓库链接");
    return;
  }
  grid.innerHTML = skeletons(urls.length);
  const results = await Promise.all(urls.map(fetchRepo));
  grid.innerHTML = results.map((r, i) => repoCard(r, urls[i])).join("");
}

function initRepos() {
  $("#repo-grid").addEventListener("click", e => {
    if (e.target.closest("[data-retry]")) loadRepos();
  });
  loadRepos();
}

/* ---------- 通用内容复制 ---------- */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* 忽略 */ }
    ta.remove();
    return ok;
  }
}

function initCopy() {
  const list = $("#contact-list");
  if (!list) return;
  list.addEventListener("click", async e => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    const text = btn.dataset.copy;
    const ok = await copyText(text);
    showToast(ok ? `${btn.dataset.copyName || "内容"}已复制到剪贴板` : "复制失败，请手动复制");
  });
}

/* ---------- 启动 ---------- */
(async function init() {
  const cfgPromise = loadJson("config").catch(err => {
    console.warn("[config] 无法读取站点配置：", err);
    return null;
  });
  initTheme();

  const cfg = await cfgPromise;
  await applyConfig(cfg);

  initNav();
  initSmoothScroll(cfg);
  initParallax();
  initReveal();
  initRepos();
  initCopy();

  // 文案填充后导航宽度可能变化，重新定位指示器
  moveIndicator($(".nav-link.is-active"));
})();
