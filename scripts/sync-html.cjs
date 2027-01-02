#!/usr/bin/env node
// 将 data/config.json 的内容同步写入 index.html 的静态默认值（SEO / 首屏无 JS 兜底）
// 用法：
//   node scripts/sync-html.cjs          # 同步并写回 index.html
//   node scripts/sync-html.cjs --check  # 仅校验是否已同步（不同步时退出码为 1）
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { httpUrl } = require("../js/site-data.js");
const { resolveBrandName } = require("../js/brand-name.js");

const esc = s => String(s).replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[ch]));

const getPath = (obj, keyPath) =>
  keyPath.split(".").reduce((o, k) => (o == null ? o : o[k]), obj);

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function detectEol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function replaceMeta(html, attrName, attrValue, content) {
  const re = new RegExp(
    `(<meta\\b[^>]*\\s${reEsc(attrName)}="${reEsc(attrValue)}"[^>]*\\scontent=")[^"]*(")`,
    "i"
  );
  return html.replace(re, (_, before, after) => `${before}${esc(content)}${after}`);
}

function setAttr(openTag, attrName, value) {
  const re = new RegExp(`(\\s${reEsc(attrName)}=")[^"]*(")`, "i");
  if (re.test(openTag)) {
    return openTag.replace(re, (_, before, after) => `${before}${esc(value)}${after}`);
  }
  return openTag.replace(/(\s*\/?>)$/, ` ${attrName}="${esc(value)}"$1`);
}

function setBooleanAttr(openTag, attrName, enabled) {
  const re = new RegExp(`\\s+${reEsc(attrName)}(?:="[^"]*")?(?=[\\s/>])`, "i");
  const stripped = openTag.replace(re, "");
  if (!enabled) return stripped;
  return stripped.replace(/(\s*\/?>)$/, ` ${attrName}$1`);
}

function resolveNameFallback(raw, studioName) {
  const resolved = resolveBrandName(raw, studioName);
  if (resolved.kind === "text") return resolved.text;
  return resolved.alt || studioName || "";
}

function renderContactItems(contacts, indent, eol) {
  const items = [];
  const list = Array.isArray(contacts) ? contacts : [];
  for (const item of list) {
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

    const i1 = indent + "  ";
    const i2 = indent + "    ";
    const i3 = indent + "      ";
    const lines = [`${i1}<li class="contact-item">`, `${i2}<div class="contact-main">`];
    if (label) lines.push(`${i3}<span class="contact-label">${esc(label)}</span>`);
    if (value) lines.push(`${i3}<span class="contact-value">${esc(value)}</span>`);
    if (note) lines.push(`${i3}<p class="contact-note">${esc(note)}</p>`);
    lines.push(`${i2}</div>`);
    if (copy || url) {
      lines.push(`${i2}<div class="contact-actions">`);
      if (copy) {
        lines.push(
          `${i3}<button class="btn-ghost btn-sm" type="button" data-copy="${esc(copy)}" data-copy-name="${esc(label || "内容")}">${esc(copyLabel)}</button>`
        );
      }
      if (url) {
        const cls = item.primary ? "btn-primary btn-sm" : "btn-ghost btn-sm";
        lines.push(
          `${i3}<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(action)} ↗</a>`
        );
      }
      lines.push(`${i2}</div>`);
    }
    lines.push(`${i1}</li>`);
    items.push(lines.join(eol));
  }
  return items;
}

/**
 * 将站点配置同步到 index.html 字符串。
 * @param {string} html
 * @param {object} cfg
 * @param {{ year?: number }} [options]
 * @returns {string}
 */
function syncHtml(html, cfg, options = {}) {
  if (!cfg || typeof cfg !== "object") return html;
  const eol = detectEol(html);
  const year = String(options.year ?? new Date().getFullYear());
  const studioName = typeof cfg.studioName === "string" ? cfg.studioName : "";
  const slogan = typeof cfg.slogan === "string" ? cfg.slogan : "";
  let out = html;

  // 1. 页面标题与元数据
  if (studioName) {
    const title = slogan ? `${studioName} · ${slogan}` : studioName;
    out = out.replace(/(<title>)[\s\S]*?(<\/title>)/i, `$1${esc(title)}$2`);
    out = replaceMeta(out, "property", "og:title", title);
    out = replaceMeta(out, "name", "twitter:title", title);
    out = replaceMeta(out, "name", "author", studioName);
    out = replaceMeta(out, "property", "og:site_name", studioName);

    out = out.replace(
      /<a\b[^>]*\bclass="brand"[^>]*>/i,
      tag => setAttr(tag, "aria-label", `${studioName} 首页`)
    );
    out = out.replace(
      /<a\b[^>]*\bclass="footer-brand"[^>]*>/i,
      tag => setAttr(tag, "aria-label", `${studioName} 回到顶部`)
    );
  }
  if (typeof cfg.description === "string" && cfg.description.trim()) {
    const desc = cfg.description.trim();
    out = replaceMeta(out, "name", "description", desc);
    out = replaceMeta(out, "property", "og:description", desc);
    out = replaceMeta(out, "name", "twitter:description", desc);
  }

  // 2. data-cfg 单值文案（copyright 单独处理占位符）
  out = out.replace(
    /(<([a-z][a-z0-9]*)\b[^>]*\bdata-cfg="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/gi,
    (full, openTag, _tag, key, _inner, closeTag) => {
      if (/\bdata-hero-name="/i.test(openTag)) return full;
      const val = getPath(cfg, key);
      if (typeof val !== "string") return full;
      const text = key === "copyright"
        ? val.split("{year}").join(year).split("{name}").join(studioName)
        : val;
      return `${openTag}${esc(text)}${closeTag}`;
    }
  );

  // 3. 顶栏 / 页脚 / 首屏主标题的文本回退默认值
  for (const attr of ["data-name-cfg", "data-hero-name"]) {
    out = out.replace(
      new RegExp(`(<([a-z][a-z0-9]*)\\b[^>]*\\b${attr}="([^"]+)"[^>]*>)([\\s\\S]*?)(<\\/\\2>)`, "gi"),
      (_full, openTag, _tag, key, _inner, closeTag) => {
        const text = resolveNameFallback(getPath(cfg, key), studioName);
        return `${openTag}${esc(text)}${closeTag}`;
      }
    );
  }

  // 4. 段落列表 data-cfg-list
  out = out.replace(
    /([ \t]*)(<([a-z][a-z0-9]*)\b[^>]*\bdata-cfg-list="([^"]+)"[^>]*>)([\s\S]*?)(<\/\3>)/gi,
    (full, indent, openTag, _tag, key, _inner, closeTag) => {
      const list = getPath(cfg, key);
      if (!Array.isArray(list)) return full;
      if (list.length === 0) return `${indent}${openTag}${closeTag}`;
      const body = list.map(p => `${indent}  <p>${esc(p)}</p>`).join(eol);
      return `${indent}${openTag}${eol}${body}${eol}${indent}${closeTag}`;
    }
  );

  // 5. 标签列表 data-cfg-tags
  out = out.replace(
    /([ \t]*)(<([a-z][a-z0-9]*)\b[^>]*\bdata-cfg-tags="([^"]+)"[^>]*>)([\s\S]*?)(<\/\3>)/gi,
    (full, indent, openTag, _tag, key, _inner, closeTag) => {
      const tags = getPath(cfg, key);
      if (!Array.isArray(tags)) return full;
      if (tags.length === 0) return `${indent}${openTag}${closeTag}`;
      const body = tags.map(t => `${indent}  <li>${esc(t)}</li>`).join(eol);
      return `${indent}${openTag}${eol}${body}${eol}${indent}${closeTag}`;
    }
  );

  // 6. 图片路径 data-cfg-src
  out = out.replace(
    /<img\b[^>]*\bdata-cfg-src="([^"]+)"[^>]*>/gi,
    (tag, key) => {
      const src = getPath(cfg, key);
      return typeof src === "string" && src.trim() ? setAttr(tag, "src", src.trim()) : tag;
    }
  );

  // 7. 通用联系渠道 #contact-list
  out = out.replace(
    /([ \t]*)(<ul\b[^>]*\bid="contact-list"[^>]*>)([\s\S]*?)(<\/ul>)/i,
    (_full, indent, openTag, _inner, closeTag) => {
      const items = renderContactItems(cfg.contacts, indent, eol);
      const nextOpen = setBooleanAttr(openTag, "hidden", items.length === 0);
      if (items.length === 0) return `${indent}${nextOpen}${closeTag}`;
      return `${indent}${nextOpen}${eol}${items.join(eol)}${eol}${indent}${closeTag}`;
    }
  );

  // 8. ICP 备案号 #icp-link
  const icp = String(cfg.icp ?? "").trim();
  out = out.replace(
    /(<a\b[^>]*\bid="icp-link"[^>]*>)([\s\S]*?)(<\/a>)/i,
    (_full, openTag, _inner, closeTag) => {
      const nextOpen = setBooleanAttr(openTag, "hidden", !icp);
      return `${nextOpen}${esc(icp)}${closeTag}`;
    }
  );

  return out;
}

function main(argv = process.argv.slice(2)) {
  const checkOnly = argv.includes("--check");
  const root = path.resolve(__dirname, "..");
  const cfgPath = path.join(root, "data", "config.json");
  const htmlPath = path.join(root, "index.html");

  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const before = fs.readFileSync(htmlPath, "utf8");
  const after = syncHtml(before, cfg);

  if (after === before) {
    console.log("index.html 已与 data/config.json 保持同步。");
    return;
  }

  if (checkOnly) {
    console.error("index.html 的静态默认值与 data/config.json 不一致，请运行：node scripts/sync-html.cjs");
    process.exitCode = 1;
    return;
  }

  fs.writeFileSync(htmlPath, after, "utf8");
  console.log("已将 data/config.json 同步至 index.html。");
}

if (require.main === module) main();

module.exports = { syncHtml };
