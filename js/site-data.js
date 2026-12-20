"use strict";

(function () {
  async function loadJson(name) {
    if (name !== "config" && name !== "repos") throw new TypeError("未知的配置文件");
    const read = suffix => fetch(`data/${name}${suffix}.json`, { cache: "no-cache" });
    let res = await read("");
    if (res.status === 404) res = await read(".example");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function httpUrl(value) {
    if (typeof value !== "string") return "";
    const text = value.trim();
    if (!/^https?:\/\/[^/\s]/i.test(text) || /[\\\x00-\x1f]/.test(text)) return "";
    try { return new URL(text).href; } catch { return ""; }
  }

  const TTL = 10 * 60 * 1000;
  const pending = new Map();
  const isCount = n => Number.isSafeInteger(n) && n >= 0;
  const text = value => typeof value === "string" ? value.trim() : "";

  // 缓存与网络数据共用同一校验，链接由仓库名重建，不透传额外字段。
  function normalize(data, id) {
    if (!data || text(data.name).toLowerCase() !== id || !isCount(data.stars) || !isCount(data.forks)) return null;
    const name = text(data.name);
    const date = text(data.updated_at);
    return {
      name, desc: text(data.desc) || "这个仓库还没有简介", stars: data.stars, forks: data.forks,
      url: `https://github.com/${name}`, language: text(data.language),
      topics: Array.isArray(data.topics) ? data.topics.map(text).filter(Boolean) : [],
      updated_at: /^\d{4}-\d\d-\d\dT/.test(date) && Number.isFinite(Date.parse(date)) ? date : "",
      homepage: httpUrl(data.homepage)
    };
  }

  async function requestRepo(name, id) {
    const key = `neko-repo:v1:${id}`;
    let cached;
    try {
      const entry = JSON.parse(localStorage.getItem(key));
      const now = Date.now();
      if (isCount(entry?.time) && entry.time <= now) {
        cached = normalize(entry.repo, id);
        if (cached && now - entry.time < TTL) return cached;
      }
    } catch { /* 存储被禁用或缓存损坏时直接请求 */ }

    const fallback = error => cached ? { ...cached, stale: true } : { error };
    let data;
    try {
      const res = await fetch(`https://api.github.com/repos/${name}`);
      if (res.status === 404) {
        try { localStorage.removeItem(key); } catch { /* 存储不可用 */ }
        return { error: `仓库不存在：${name}` };
      }
      if (res.status === 403 || res.status === 429) return fallback("GitHub API 访问频率受限，请稍后再试");
      if (!res.ok) return { error: `请求失败（HTTP ${res.status}）` };
      data = await res.json();
    } catch (err) {
      if (err instanceof SyntaxError) return { error: "GitHub 返回的数据无法解析" };
      return fallback("网络异常，无法连接 GitHub API");
    }
    const repo = data && normalize({
      name: data.full_name, desc: data.description, stars: data.stargazers_count, forks: data.forks_count,
      language: data.language, topics: data.topics, updated_at: data.updated_at, homepage: data.homepage
    }, id);
    if (!repo) return { error: "GitHub 仓库数据无效" };
    try {
      localStorage.setItem(key, JSON.stringify({ time: Date.now(), repo }));
    } catch { /* 写入失败不影响当前展示 */ }
    return repo;
  }

  async function fetchRepo(url) {
    const match = httpUrl(url).match(/^https?:\/\/github\.com\/([a-z0-9-]+\/[\w.-]+?)\/?(?:[?#].*)?$/i);
    const name = match?.[1].replace(/\.git$/i, "");
    if (!name || /\/\.{0,2}$/.test(name)) return { error: "请提供有效的 GitHub 仓库链接" };
    const id = name.toLowerCase();
    if (!pending.has(id)) {
      pending.set(id, requestRepo(name, id).finally(() => pending.delete(id)));
    }
    return pending.get(id);
  }

  const api = { loadJson, httpUrl, fetchRepo };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.NekoData = api;
})();
