const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
let state = null;
let candidates = [];

init();

async function init(){
  bind();
  await load();
}

function bind(){
  $$(".side button").forEach(btn=>btn.addEventListener("click",()=>switchPanel(btn.dataset.panel)));
  $("#sourceForm").addEventListener("submit", scanSource);
  $("#importCandidates").addEventListener("click", importCandidates);
  $("#refreshAll").addEventListener("click", refreshAll);
  $("#articleForm").addEventListener("submit", saveArticle);
  $("#adForm").addEventListener("submit", saveAd);
}

async function load(){
  state = await api("/api/state");
  render();
}

function switchPanel(panel){
  $$(".side button").forEach(btn=>btn.classList.toggle("active",btn.dataset.panel===panel));
  $$(".panel").forEach(sec=>sec.classList.toggle("active",sec.id===`panel-${panel}`));
  if(panel==="site") renderPublicSite();
}

async function scanSource(e){
  e.preventDefault();
  $("#status").textContent = "取得中です。";
  const body = {
    url: $("#sourceUrl").value,
    name: $("#sourceName").value,
    category: $("#sourceCategory").value || "総合",
    limit: Number($("#sourceLimit").value),
    rank: Number($("#sourceRank").value),
    autoFetch: $("#sourceAuto").checked
  };
  const result = await api("/api/sources/scan",{method:"POST",body});
  candidates = result.candidates || [];
  state = result.state || state;
  $("#status").textContent = candidates.length ? `${candidates.length}件の記事候補を見つけました。` : "候補は見つかりませんでした。";
  render();
}

async function importCandidates(){
  const selected = candidates.filter((_,i)=>$(`#candidate-${i}`)?.checked);
  const result = await api("/api/articles/import",{method:"POST",body:{candidates:selected}});
  state = result.state;
  candidates = [];
  $("#status").textContent = `${result.imported}件を追加しました。`;
  render();
}

async function refreshAll(){
  $("#status").textContent = "全サイトを更新中です。";
  const result = await api("/api/sources/refresh-all",{method:"POST"});
  state = result.state;
  $("#status").textContent = result.imported ? `新着${result.imported}件を追加しました。` : "新着はありません。";
  render();
}

async function saveArticle(e){
  e.preventDefault();
  const body = {
    url: $("#articleUrl").value,
    title: $("#articleTitle").value,
    site: $("#articleSite").value,
    category: $("#articleCategory").value,
    description: $("#articleDescription").value,
    image: $("#articleImage").value,
    rank: Number($("#articleRank").value)
  };
  const result = await api("/api/articles",{method:"POST",body});
  state = result.state;
  e.target.reset();
  render();
}

async function saveAd(e){
  e.preventDefault();
  const body = {name:$("#adName").value,placement:$("#adPlacement").value,size:$("#adSize").value,code:$("#adCode").value};
  const result = await api("/api/ads",{method:"POST",body});
  state = result.state;
  e.target.reset();
  render();
}

function render(){
  renderCandidates();
  renderSources();
  renderArticles();
  renderAds();
  renderPublicSite();
}

function renderCandidates(){
  $("#candidateList").innerHTML = candidates.length ? candidates.map((c,i)=>`
    <label class="candidate"><input id="candidate-${i}" type="checkbox" checked><span><b>${esc(c.title)}</b><br><small>${esc(c.url)}</small></span></label>
  `).join("") : `<p class="meta">候補はまだありません。</p>`;
}

function renderSources(){
  $("#sourceList").innerHTML = state.sources.length ? state.sources.map(s=>`
    <article class="source"><div><b>${esc(s.name)}</b><div class="meta">${esc(s.category)} / ${s.autoFetch===false?"自動取得OFF":"自動取得ON"} / 最終取得 ${s.lastScannedAt?timeAgo(s.lastScannedAt):"未取得"}</div><small>${esc(s.url)}</small></div>
    <div><button onclick="refreshSource('${s.id}')">更新</button> <button onclick="toggleSource('${s.id}')">切替</button></div></article>
  `).join("") : `<p class="meta">登録済みサイトはありません。</p>`;
}

function renderArticles(){
  $("#articleList").innerHTML = state.articles.map(a=>`
    <article class="item"><div><b>${esc(a.title)}</b><div class="meta">${esc(a.category)} / ${esc(a.site)} / ${timeAgo(a.createdAt)}</div><small>${esc(a.url)}</small></div><button onclick="deleteArticle('${a.id}')">削除</button></article>
  `).join("");
}

function renderAds(){
  $("#adList").innerHTML = state.ads.map(a=>`
    <article class="ad"><div><b>${esc(a.name)}</b><div class="meta">${esc(a.placement)} / ${esc(a.size)}</div></div><button onclick="deleteAd('${a.id}')">削除</button></article>
  `).join("");
}

function renderPublicSite(){
  const topAds = renderAdSlots("top");
  const midAds = renderAdSlots("middle");
  const bottomAds = renderAdSlots("bottom");
  const sidebarAds = renderAdSlots("sidebar");
  const articles = state.articles.map((a,i)=>`${i===4?midAds:""}${renderArticle(a)}`).join("");
  $("#publicSite").innerHTML = `<div class="card"><h2>${esc(state.settings.siteTitle)}</h2><div class="news-layout"><main>${topAds}${articles}${bottomAds}</main><aside>${sidebarAds}<h3>人気リンク</h3>${state.articles.slice(0,6).map(a=>`<p><a href="${esc(a.url)}" target="_blank">${esc(a.title)}</a></p>`).join("")}</aside></div></div>`;
}

function renderArticle(a){
  return `<a class="news-item" href="${esc(a.url)}" target="_blank"><div class="thumb">NEWS</div><div><h3>${esc(a.title)}</h3><p>${esc(a.description||"リンク先の記事を紹介しています。")}</p><div class="meta">${esc(a.category)} / ${"★".repeat(Number(a.rank)||1)} / 引用元: ${esc(a.site)}</div></div></a>`;
}

function renderAdSlots(place){
  return state.ads.filter(a=>a.placement===place && a.enabled!==false).map(a=>`<section class="ad-slot"><div class="meta">広告</div><div class="ad-box">${a.code||esc(a.size)}</div></section>`).join("");
}

async function refreshSource(id){ const r=await api(`/api/sources/${id}/refresh`,{method:"POST"}); state=r.state; render(); }
async function toggleSource(id){ const r=await api(`/api/sources/${id}/toggle`,{method:"PATCH"}); state=r.state; render(); }
async function deleteArticle(id){ const r=await api(`/api/articles/${id}`,{method:"DELETE"}); state=r.state; render(); }
async function deleteAd(id){ const r=await api(`/api/ads/${id}`,{method:"DELETE"}); state=r.state; render(); }

async function api(url, opts={}){
  const res = await fetch(url,{method:opts.method||"GET",headers:{"content-type":"application/json"},body:opts.body?JSON.stringify(opts.body):undefined});
  const data = await res.json();
  if(!res.ok) throw new Error(data.error||"API error");
  return data;
}

function esc(v=""){return String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;")}
function timeAgo(iso){const m=Math.max(1,Math.floor((Date.now()-new Date(iso).getTime())/60000));if(m<60)return`${m}分前`;const h=Math.floor(m/60);if(h<24)return`${h}時間前`;return`${Math.floor(h/24)}日前`}
