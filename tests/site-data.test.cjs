"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = require.resolve("../js/site-data.js");
const { loadJson, httpUrl, fetchRepo } = require(source);

test("默认站点配置使用 SVG 字标并预留顶栏和页脚尺寸", () => {
  const config = JSON.parse(fs.readFileSync(require.resolve("../data/config.json"), "utf8"));
  const repos = JSON.parse(fs.readFileSync(require.resolve("../data/repos.json"), "utf8"));
  const expected = "assets/logo-title.svg";
  assert.deepEqual(config.brandName, { image: expected, alt: "NekoHome", width: 136, height: 28 });
  assert.deepEqual(config.footerName, { image: expected, alt: "NekoHome", width: 184, height: 38 });
  assert.ok(fs.existsSync(require.resolve("../" + expected)));
  assert.ok(Array.isArray(repos) && repos.length > 0);
});

test("提供可直接加载的浏览器脚本与相同的 CommonJS 接口", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(source, "utf8"), { window, URL });
  for (const api of [window.NekoData, require(source)]) {
    assert.equal(typeof api.loadJson, "function");
    assert.equal(typeof api.httpUrl, "function");
    assert.equal(typeof api.fetchRepo, "function");
  }
});

function server(t, ...responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push([url, options]);
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response;
  });
  return calls;
}

test("loadJson 优先读本地配置，只有 404 回退示例，两次都需重新验证", async t => {
  const calls = server(t, Response.json({ studioName: "Neko" }), new Response(null, { status: 404 }), Response.json(["repo"]));
  assert.deepEqual(await loadJson("config"), { studioName: "Neko" });
  assert.deepEqual(await loadJson("repos"), ["repo"]);
  assert.deepEqual(calls, [
    ["data/config.json", { cache: "no-cache" }],
    ["data/repos.json", { cache: "no-cache" }],
    ["data/repos.example.json", { cache: "no-cache" }]
  ]);
});

test("loadJson 不掩盖 HTTP、解析或网络错误，示例不存在时也抛错", async t => {
  const calls = server(t, new Response(null, { status: 500 }), new Response("bad"), new Error("offline"),
    new Response(null, { status: 404 }), new Response(null, { status: 404 }));
  await assert.rejects(loadJson("config"), /500/);
  await assert.rejects(loadJson("config"), SyntaxError);
  await assert.rejects(loadJson("config"), /offline/);
  await assert.rejects(loadJson("config"), /404/);
  await assert.rejects(loadJson("../other"));
  assert.equal(calls.length, 5);
  assert.equal(calls[4][0], "data/config.example.json");
});

test("httpUrl 仅接受绝对 HTTP(S) 字符串，返回标准化链接", () => {
  assert.equal(httpUrl(" HTTPS://Example.COM:443/文档 "), "https://example.com/%E6%96%87%E6%A1%A3");
  assert.equal(httpUrl("http://example.org"), "http://example.org/");
  for (const value of [null, ["https://example.org"], "", "/a", "//example.org", "https:example.org",
    "https:///example.org", "https://", "http://a b", "javascript:alert(1)", "data:text/html,a", "ftp://example.org"]) {
    assert.equal(httpUrl(value), "");
  }
});

const url = "https://github.com/Neko/Home";
const raw = {
  full_name: "Neko/Home", html_url: url, description: "官网", stargazers_count: 42, forks_count: 2,
  language: "JavaScript", topics: ["site", "neko"], updated_at: "2026-01-02T03:04:05Z", homepage: "https://EXAMPLE.org"
};
const repo = {
  name: "Neko/Home", url, desc: "官网", stars: 42, forks: 2,
  language: "JavaScript", topics: ["site", "neko"], updated_at: "2026-01-02T03:04:05Z", homepage: "https://example.org/"
};

function storage(t) {
  const data = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: key => data.delete(key)
  } });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  return data;
}

test("fetchRepo 提取字段，同仓库合并并发请求，满 10 分钟才刷新", async t => {
  const data = storage(t);
  let now = 1700000000000;
  t.mock.method(Date, "now", () => now);
  const calls = server(t, Response.json(raw), Response.json({ ...raw, stargazers_count: 43 }));
  assert.deepEqual(await Promise.all([fetchRepo(url), fetchRepo(url.toLowerCase() + ".git/?x=1#readme")]), [repo, repo]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0].toLowerCase(), "https://api.github.com/repos/neko/home");
  assert.equal(data.size, 1);
  now += 599999;
  assert.deepEqual(await fetchRepo(url), repo);
  assert.equal(calls.length, 1);
  now++;
  assert.equal((await fetchRepo(url)).stars, 43);
  assert.equal(calls.length, 2);
});

test("fetchRepo 不同仓库独立缓存，空字段和非法可选字段不会透传", async t => {
  storage(t);
  const other = { ...raw, full_name: "Other/Home", html_url: "https://github.com/Other/Home",
    description: null, language: {}, topics: ["web", 3, null], updated_at: "not a date", homepage: "javascript:alert(1)" };
  const calls = server(t, Response.json(raw), Response.json(other));
  await fetchRepo(url);
  const result = await fetchRepo(other.html_url);
  assert.equal(result.name, "Other/Home");
  assert.equal(typeof result.desc, "string");
  assert.deepEqual(result.topics, ["web"]);
  assert.equal(result.language, "");
  assert.equal(result.updated_at, "");
  assert.equal(result.homepage, "");
  assert.deepEqual(await fetchRepo(url), repo);
  assert.equal(calls.length, 2);
});

test("fetchRepo 拒绝伪造主机、非法路径或非字符串，不发请求", async t => {
  const calls = server(t);
  for (const value of [null, [url], "https://notgithub.com/Neko/Home", "https://github.com@evil.org/Neko/Home",
    "https://user@github.com/Neko/Home", "https://github.com/Neko", "https://github.com/Neko/%2F", "javascript:" + url]) {
    assert.match((await fetchRepo(value)).error, /链接/);
  }
  assert.equal(calls.length, 0);
});

test("fetchRepo 过期后仅限流、断网使用旧值；404 淘汰旧值，失败后可重试", async t => {
  storage(t);
  let now = 1700000000000;
  t.mock.method(Date, "now", () => now);
  const status = n => new Response(null, { status: n });
  const dropped = new Response(new ReadableStream({ start(controller) { controller.error(new TypeError("offline")); } }));
  server(t, Response.json(raw), status(403), status(429), new Error("offline"), dropped, status(404),
    new Error("offline"), status(429), status(500), Response.json(raw));
  assert.deepEqual(await fetchRepo(url), repo);
  now += 600001;
  for (let i = 0; i < 4; i++) assert.deepEqual(await fetchRepo(url), { ...repo, stale: true });
  assert.match((await fetchRepo(url)).error, /不存在/);
  assert.match((await fetchRepo(url)).error, /网络/);
  assert.match((await fetchRepo(url)).error, /受限|限流/);
  assert.match((await fetchRepo(url)).error, /500/);
  assert.deepEqual(await fetchRepo(url), repo);
});

test("fetchRepo 忽略损坏、未来时间戳、伪造身份与非法数值缓存，重验可选字段", async t => {
  const data = storage(t);
  t.mock.method(Date, "now", () => 1700000000000);
  const calls = server(t, ...Array.from({ length: 6 }, () => Response.json(raw)));
  assert.deepEqual(await fetchRepo(url), repo);
  const [[key, clean]] = data;
  for (const bad of ["{", clean.replace("1700000000000", "1800000000000"), clean.replace("Neko/Home", "Bad/Home"),
    clean.replace(":42", ":\"<img>\""), clean.replace(":42", ":-1")]) {
    data.set(key, bad);
    assert.deepEqual(await fetchRepo(url), repo);
  }
  assert.equal(calls.length, 6);
  data.set(key, clean.replace(url, "javascript:alert(1)").replace("https://example.org/", "javascript:alert(2)"));
  const safe = await fetchRepo(url);
  assert.equal(safe.url, url);
  assert.equal(safe.homepage, "");
});

test("fetchRepo 存储访问被禁用或写入失败仍返回请求结果", async t => {
  storage(t);
  server(t, Response.json(raw), Response.json(raw));
  localStorage.setItem = () => { throw new Error("quota"); };
  assert.deepEqual(await fetchRepo(url), repo);
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("blocked"); } });
  assert.deepEqual(await fetchRepo(url), repo);
});

test("fetchRepo 拒绝异常 API 响应，不将错误写入缓存", async t => {
  const data = storage(t);
  server(t, new Response("bad"), Response.json(null), Response.json({ ...raw, full_name: "Bad/Home" }),
    Response.json({ ...raw, forks_count: "23" }), Response.json({ ...raw, stargazers_count: 1.2 }));
  for (let i = 0; i < 5; i++) assert.match((await fetchRepo(url)).error, /数据/);
  assert.equal(data.size, 0);
});
