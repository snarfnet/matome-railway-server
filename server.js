import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "matome-data.json");
const AUTO_FETCH_MINUTES = Number(process.env.AUTO_FETCH_MINUTES || 15);

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const defaultState = {
  settings: {
    siteTitle: "Matome Links",
    autoFetchMinutes: AUTO_FETCH_MINUTES
  },
  sources: [],
  articles: [
    seedArticle("https://example.com/news/ev-manual", "EVなのに疑似MTを再現する新技術が話題に", "サンプル速報", "総合", 2),
    seedArticle("https://example.com/entertainment/dress", "人気俳優のドレス姿に注目、写真投稿から一気に拡散", "芸能サンプルNEO", "芸能", 3),
    seedArticle("https://example.com/web/ai-image", "AI画像の扱いをめぐる新ルール、クリエイター側の反応は", "Web+サンプル", "Web+", 3)
  ],
  ads: [
    { id: id(), name: "記事上 レスポンシブ", placement: "top", size: "responsive", code: "", enabled: true },
    { id: id(), name: "サイドバー 300x250", placement: "sidebar", size: "300x250", code: "", enabled: true }
  ]
};

let stateCache = null;
let refreshRunning = false;

app.get("/health", (_req, res) => res.json({ ok: true }));

app.get("/api/state", async (_req, res) => {
  res.json(await loadState());
});

app.post("/api/sources/scan", async (req, res) => {
  const state = await loadState();
  const source = normalizeSource(req.body);
  if (!source.url) return res.status(400).json({ error: "URLが必要です。" });

  try {
    const candidates = await fetchSourceCandidates(source, state);
    upsertSource(state, { ...source, status: "ok", foundCount: candidates.length });
    await saveState(state);
    res.json({ candidates, state });
  } catch {
    upsertSource(state, { ...source, status: "error", foundCount: 0 });
    await saveState(state);
    res.status(502).json({ error: "取得に失敗しました。", state });
  }
});

app.post("/api/articles/import", async (req, res) => {
  const state = await loadState();
  const imported = addArticles(state, Array.isArray(req.body.candidates) ? req.body.candidates : []);
  await saveState(state);
  res.json({ imported, state });
});

app.post("/api/articles", async (req, res) => {
  const state = await loadState();
  const article = {
    id: req.body.id || id(),
    url: normalizeUrl(req.body.url),
    title: String(req.body.title || "").trim(),
    site: String(req.body.site || getHost(req.body.url)).trim(),
    category: String(req.body.category || "総合").trim(),
    description: String(req.body.description || "").trim(),
    image: String(req.body.image || "").trim(),
    rank: Number(req.body.rank || 1),
    createdAt: req.body.createdAt || new Date().toISOString()
  };
  if (!article.url || !article.title) return res.status(400).json({ error: "URLとタイトルが必要です。" });
  state.articles = [article, ...state.articles.filter((item) => item.id !== article.id && item.url !== article.url)];
  await saveState(state);
  res.json({ state });
});

app.delete("/api/articles/:id", async (req, res) => {
  const state = await loadState();
  state.articles = state.articles.filter((item) => item.id !== req.params.id);
  await saveState(state);
  res.json({ state });
});

app.post("/api/sources/refresh-all", async (_req, res) => {
  const result = await refreshAllSources();
  res.json(result);
});

app.post("/api/sources/:id/refresh", async (req, res) => {
  const state = await loadState();
  const source = state.sources.find((item) => item.id === req.params.id);
  if (!source) return res.status(404).json({ error: "サイトが見つかりません。" });
  const imported = await refreshSource(state, source);
  await saveState(state);
  res.json({ imported, state });
});

app.patch("/api/sources/:id/toggle", async (req, res) => {
  const state = await loadState();
  state.sources = state.sources.map((source) => source.id === req.params.id ? { ...source, autoFetch: source.autoFetch === false } : source);
  await saveState(state);
  res.json({ state });
});

app.delete("/api/sources/:id", async (req, res) => {
  const state = await loadState();
  state.sources = state.sources.filter((source) => source.id !== req.params.id);
  await saveState(state);
  res.json({ state });
});

app.post("/api/ads", async (req, res) => {
  const state = await loadState();
  const ad = {
    id: req.body.id || id(),
    name: String(req.body.name || "広告枠").trim(),
    placement: String(req.body.placement || "sidebar"),
    size: String(req.body.size || "responsive"),
    code: String(req.body.code || ""),
    enabled: req.body.enabled !== false
  };
  state.ads = [ad, ...state.ads.filter((item) => item.id !== ad.id)];
  await saveState(state);
  res.json({ state });
});

app.delete("/api/ads/:id", async (req, res) => {
  const state = await loadState();
  state.ads = state.ads.filter((ad) => ad.id !== req.params.id);
  await saveState(state);
  res.json({ state });
});

app.get("/api/export", async (_req, res) => {
  const state = await loadState();
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("content-disposition", "attachment; filename=matome-data.json");
  res.send(JSON.stringify(state, null, 2));
});

app.listen(PORT, () => {
  console.log(`Matome server running on ${PORT}`);
});

setInterval(() => {
  refreshAllSources().catch((error) => console.error("auto refresh failed", error));
}, AUTO_FETCH_MINUTES * 60 * 1000);

async function loadState() {
  if (stateCache) return stateCache;
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    stateCache = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
  } catch {
    stateCache = structuredClone(defaultState);
    await saveState(stateCache);
  }
  stateCache.sources ||= [];
  stateCache.articles ||= [];
  stateCache.ads ||= [];
  return stateCache;
}

async function saveState(state) {
  stateCache = state;
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(state, null, 2), "utf8");
}

function seedArticle(url, title, site, category, rank) {
  return { id: id(), url, title, site, category, description: `${site} の記事リンクです。`, image: "", rank, createdAt: new Date().toISOString() };
}

function normalizeSource(body) {
  const url = normalizeUrl(body.url);
  return {
    id: body.id || id(),
    url,
    name: String(body.name || getHost(url)).trim(),
    category: String(body.category || "総合").trim(),
    limit: Number(body.limit || 20),
    rank: Number(body.rank || 2),
    autoFetch: body.autoFetch !== false,
    lastScannedAt: new Date().toISOString()
  };
}

async function refreshAllSources() {
  if (refreshRunning) return { imported: 0, running: true, state: await loadState() };
  refreshRunning = true;
  const state = await loadState();
  let imported = 0;
  try {
    for (const source of state.sources.filter((item) => item.autoFetch !== false)) {
      imported += await refreshSource(state, source);
    }
    await saveState(state);
    return { imported, state };
  } finally {
    refreshRunning = false;
  }
}

async function refreshSource(state, source) {
  try {
    const candidates = await fetchSourceCandidates(source, state);
    const imported = addArticles(state, candidates);
    Object.assign(source, { status: "ok", foundCount: candidates.length, importedCount: imported, lastScannedAt: new Date().toISOString() });
    return imported;
  } catch {
    Object.assign(source, { status: "error", lastScannedAt: new Date().toISOString() });
    return 0;
  }
}

async function fetchSourceCandidates(source, state) {
  const text = await fetchReadableText(source.url);
  const existing = new Set(state.articles.map((article) => article.url));
  return extractArticleLinks(text, source.url)
    .slice(0, Number(source.limit) || 20)
    .filter((item) => !existing.has(item.url))
    .map((item) => ({
      ...item,
      site: source.name || getHost(source.url),
      category: source.category || "総合",
      rank: Number(source.rank) || 2,
      description: `${source.name || getHost(source.url)} の記事リンクです。`,
      image: ""
    }));
}

async function fetchReadableText(url) {
  const target = normalizeUrl(url);
  const response = await fetch(`https://r.jina.ai/http://${target}`);
  if (!response.ok) throw new Error("fetch failed");
  return response.text();
}

function extractArticleLinks(markdown, sourceUrl) {
  const source = new URL(sourceUrl);
  const links = [];
  const seen = new Set();
  const linkPattern = /\[([^\]\n]{6,140})\]\(([^)\s]+)\)/g;
  let match;
  while ((match = linkPattern.exec(markdown)) !== null) {
    const title = cleanTitle(match[1]);
    const url = normalizeUrl(match[2], sourceUrl);
    if (!url || seen.has(url)) continue;
    const parsed = new URL(url);
    if (isWeakLink(title, parsed, source)) continue;
    seen.add(url);
    links.push({ title, url });
  }
  return links;
}

function isWeakLink(title, url, source) {
  const weakTitles = ["home", "rss", "feed", "about", "contact", "privacy", "お問い合わせ", "トップ", "ホーム", "次へ", "前へ", "続きを読む"];
  const lower = title.toLowerCase();
  if (weakTitles.some((word) => lower === word || title.includes(word))) return true;
  if (/\.(jpg|jpeg|png|gif|webp|svg|pdf)$/i.test(url.pathname)) return true;
  if (title.length < 8) return true;
  if (url.hostname.replace(/^www\./, "") === source.hostname.replace(/^www\./, "")) {
    const navPath = /\/(search|category|tag|author|about|contact|privacy|feed|rss|page)(\/|$)/i;
    if (url.pathname === "/" || navPath.test(url.pathname)) return true;
    if (url.search && /[?&](q|s|keyword|cat|tag)=/i.test(url.search)) return true;
  }
  if (/amazon\./i.test(url.hostname) || /\/dp\//i.test(url.pathname)) return true;
  return false;
}

function addArticles(state, candidates) {
  const existing = new Set(state.articles.map((article) => article.url));
  const fresh = candidates.filter((item) => item.url && item.title && !existing.has(item.url));
  const now = Date.now();
  const articles = fresh.map((item, index) => ({
    id: id(),
    url: item.url,
    title: item.title,
    site: item.site || getHost(item.url),
    category: item.category || "総合",
    description: item.description || `${item.site || getHost(item.url)} の記事リンクです。`,
    image: item.image || "",
    rank: Number(item.rank || 1),
    createdAt: new Date(now - index * 60000).toISOString()
  }));
  state.articles = [...articles, ...state.articles];
  return articles.length;
}

function upsertSource(state, source) {
  const existing = state.sources.find((item) => item.url === source.url);
  if (existing) Object.assign(existing, source, { id: existing.id, lastScannedAt: new Date().toISOString() });
  else state.sources.unshift({ ...source, id: id(), lastScannedAt: new Date().toISOString() });
}

function normalizeUrl(value, base) {
  try {
    const raw = String(value || "").startsWith("http") ? value : new URL(value, base).href;
    const url = new URL(raw);
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return "";
  }
}

function getHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function cleanTitle(title) {
  return String(title).replace(/\s+/g, " ").replace(/^[#\-* ]+/, "").trim();
}

function id() {
  return crypto.randomUUID();
}
