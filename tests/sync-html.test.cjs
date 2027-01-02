"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { syncHtml } = require("../scripts/sync-html.cjs");

const root = path.resolve(__dirname, "..");
const realHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const realCfg = JSON.parse(fs.readFileSync(path.join(root, "data", "config.json"), "utf8"));

test("syncHtml 同步标题、文案、列表、图片、联系渠道与备案号并保持幂等", () => {
  const cfg = {
    studioName: "MeowLab",
    brandName: "{name} 工作室",
    footerName: { image: "assets/logo.svg", alt: "MeowLab Footer" },
    heroTags: "独立小作坊",
    slogan: "写点好玩的东西",
    about: {
      title: "关于小作坊",
      paragraphs: ["第一段 <script>", "第二段 & 更多"],
      tags: ["工具", "开源"]
    },
    aboutImage: "assets/custom-about.webp",
    products: { title: "作品集", description: "一些公开仓库" },
    join: { title: "联系我们", description: "来群里聊天" },
    contacts: [
      { label: "GitHub", value: "MeowLab", url: "https://github.com/MeowLab", action: "主页" },
      { label: "邮箱", value: "hi@meow.test", copy: "hi@meow.test", copyLabel: "复制邮箱", note: "工作日回复" },
      { label: "非法协议", url: "javascript:alert(1)" }
    ],
    copyright: "© 2026-{year} {name}",
    icp: "京ICP备123456号"
  };

  const once = syncHtml(realHtml, cfg, { year: 2027 });
  const twice = syncHtml(once, cfg, { year: 2027 });
  assert.equal(twice, once, "重复执行应完全幂等");

  assert.match(once, /<title>MeowLab · 写点好玩的东西<\/title>/);
  assert.match(once, /property="og:title" content="MeowLab · 写点好玩的东西"/);
  assert.match(once, /name="twitter:title" content="MeowLab · 写点好玩的东西"/);
  assert.match(once, /name="author" content="MeowLab"/);
  assert.match(once, /aria-label="MeowLab 首页"/);
  assert.match(once, /aria-label="MeowLab 回到顶部"/);
  assert.match(once, /data-name-cfg="brandName">MeowLab 工作室</);
  assert.match(once, /data-hero-name="brandName">MeowLab 工作室</);
  assert.match(once, /data-name-cfg="footerName">MeowLab Footer</);
  assert.match(once, /<p>第一段 &lt;script&gt;<\/p>/);
  assert.match(once, /<p>第二段 &amp; 更多<\/p>/);
  assert.match(once, /<li>工具<\/li>/);
  assert.match(once, /<li>开源<\/li>/);
  assert.match(once, /data-cfg-src="aboutImage" src="assets\/custom-about\.webp"/);
  assert.match(once, /data-copy="hi@meow\.test" data-copy-name="邮箱">复制邮箱<\/button>/);
  assert.match(once, /<p class="contact-note">工作日回复<\/p>/);
  assert.doesNotMatch(once, /javascript:alert/);
  assert.match(once, /data-cfg="copyright">© 2026-2027 MeowLab<\/span>/);
  assert.match(once, /id="icp-link">京ICP备123456号<\/a>/);
  // 未配置 description 时保留原手工文案
  assert.match(once, /name="description" content="NekoHome 工作室。来看看我们的项目喵。加入我们喵。"/);
});

test("syncHtml 在 contacts 与 icp 为空时正确设置 hidden 属性，并保留原换行符", () => {
  const lfHtml = realHtml.replace(/\r\n/g, "\n");
  const out = syncHtml(lfHtml, {
    ...realCfg,
    contacts: [],
    icp: "",
    description: "自定义摘要"
  }, { year: 2027 });

  assert.equal(out.includes("\r\n"), false, "应保留 LF 换行风格");
  assert.match(out, /id="contact-list"[^>]*\bhidden><\/ul>/);
  assert.match(out, /id="icp-link"[^>]*\bhidden><\/a>/);
  assert.match(out, /name="description" content="自定义摘要"/);
  assert.match(out, /property="og:description" content="自定义摘要"/);
  assert.match(out, /name="twitter:description" content="自定义摘要"/);
});
