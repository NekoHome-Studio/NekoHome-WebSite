// 可选的浏览器自测。只读取本地文件；模拟 GitHub，不消耗 API 配额。
"use strict";
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright-core");
const root = path.resolve(__dirname, "..");
const config = require("../data/config.json");
const repo = {
  full_name: "NekoHome-Studio/NekoHome-WebSite", description: "工作室网站",
  html_url: "https://github.com/NekoHome-Studio/NekoHome-WebSite",
  stargazers_count: 12, forks_count: 3, language: "JavaScript", topics: ["studio", "website"],
  updated_at: "2026-03-01T05:00:00Z", homepage: "https://studio.example.org/"
};

async function check(browser) {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  let requests = 0;
  await page.route("https://api.github.com/**", route => {
    requests++;
    return route.fulfill({ json: repo, headers: { "access-control-allow-origin": "*" } });
  });
  // 读取本地仓库文件，避免依赖外网。
  await page.route("https://neko.test/**", route => {
    const url = new URL(route.request().url());
    return route.fulfill({ path: path.join(root, url.pathname === "/" ? "index.html" : url.pathname) });
  });
  await page.goto("https://neko.test/");
  await page.locator(".repo-card:not(.skeleton)").first().waitFor();
  const grid = page.locator("#repo-grid");
  assert.match(await grid.innerText(), /JavaScript/);
  assert.match(await grid.innerText(), /website/);
  assert.equal(await grid.locator("time").getAttribute("datetime"), repo.updated_at);
  assert.equal(await grid.getByRole("link", { name: /主页/ }).getAttribute("href"), repo.homepage);
  assert.equal(await page.locator("#contact-list a").first().getAttribute("href"), "https://github.com/NekoHome-Studio");
  assert.equal(await page.locator("#contact-list .contact-item").count(), config.contacts.length);
  assert.equal(await page.locator("#icp-link").isVisible(), Boolean(config.icp));
  assert.equal(await page.locator("img:not([width][height][loading])").count(), 0);
  for (const image of await page.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    assert.ok(await image.evaluate(async el => {
      await el.decode();
      return el.naturalWidth === Number(el.getAttribute("width")) && el.naturalHeight === Number(el.getAttribute("height"));
    }), await image.getAttribute("src"));
  }
  assert.match(await page.title(), /NekoHome/);
  assert.equal(requests, 1);
  await page.reload();
  await grid.locator("time").waitFor();
  assert.equal(requests, 1, "刷新应命中缓存");

  for (const width of [320, 375, 449, 450, 599, 600, 767, 768, 991, 992, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const clipped = await page.evaluate(async () => {
      await document.fonts.ready;
      const elements = document.querySelectorAll(".topbar a, button, .hero-title, .repo-card, .contact-item, .footer-brand, .footer-nav, #contact-list a");
      return [...elements].filter(el => {
        const r = el.getBoundingClientRect();
        return r.width && (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 1 ||
          (el.closest(".topbar") && (r.top < 0 || r.bottom > document.querySelector(".topbar").offsetHeight)));
      }).map(el => el.outerHTML.slice(0, 90));
    });
    assert.deepEqual(clipped, [], `视口 ${width}px: ${clipped}`);
  }

  for (const motion of ["reduce", "no-preference"]) {
    await page.emulateMedia({ reducedMotion: motion });
    await page.setViewportSize({ width: motion === "reduce" ? 375 : 1440, height: 800 });
    await page.goto(`https://neko.test/?motion=${motion}`);
    await grid.locator("time").waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#main");
    await page.keyboard.press("Enter");
    await page.waitForSelector("main:focus");
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), "#products");
    await page.keyboard.press("Enter");
    await page.waitForSelector("#products:focus");
    await page.waitForSelector('.nav-link[href="#products"][aria-current="location"]');
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), repo.html_url);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("href"), repo.homepage);
  }

  await page.setViewportSize({ width: 1024, height: 1366 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("https://neko.test/?tablet");
  await grid.locator("time").waitFor();
  for (const id of ["about", "products", "join"]) {
    await page.locator(`.nav-link[href="#${id}"]`).press("Enter");
    await page.waitForSelector(`#${id}:focus`);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.nav-link[aria-current="location"]').getAttribute("href"), `#${id}`);
  }

  await page.route("https://neko.test/data/config.json", route => route.fulfill({ json: {
    ...config, icp: "", contacts: [
      { label: "博客", url: "https://blog.example.org", action: "访问博客" },
      { label: "交流群", value: "12345", copy: "12345" },
      { label: "无效", url: "javascript:void(0)" }
    ]
  } }));
  await page.reload();
  await page.locator('[data-copy="12345"]').waitFor();
  assert.equal(await page.locator("#icp-link").isVisible(), false);
  assert.deepEqual(await page.locator("#contact-list a").allTextContents(), ["访问博客 ↗"]);
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", {
    get() { throw new DOMException("blocked", "SecurityError"); }
  }));
  await page.goto("https://neko.test/?storage=blocked");
  await grid.locator("time").waitFor();
  assert.equal(requests, 2);
  const theme = await page.locator("html").getAttribute("data-bs-theme");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("id"), "theme-toggle");
  await page.keyboard.press("Space");
  assert.notEqual(await page.locator("html").getAttribute("data-bs-theme"), theme);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").getAttribute("href"), "#join");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#join:focus");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").textContent(), "访问博客 ↗");
  assert.notEqual(await page.locator(":focus").evaluate(el => getComputedStyle(el).outlineStyle), "none");
  assert.deepEqual(errors, []);
  console.log("通过：配置加载、仓库数据与缓存、社交配置、图片、11 种断点视口及平板竖屏、键盘与减少动效。");
}

(async () => {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  try { await check(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
