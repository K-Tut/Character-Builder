const APP_VERSION = "2026-12-16b";
"use strict";
/* ============ UI: state, binding, home, builder ============ */

function target() { return S.draft || S.char; }
function getPath(o, p) { return p.split(".").reduce((a, k) => a == null ? a : a[k], o); }
function setPath(o, p, v) {
  const ks = p.split("."); let cur = o;
  for (let i = 0; i < ks.length - 1; i++) { if (cur[ks[i]] == null || typeof cur[ks[i]] !== "object") cur[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; cur = cur[ks[i]]; }
  cur[ks[ks.length - 1]] = v;
}
function readVal(el) {
  if (el.type === "checkbox") return el.checked;
  if (el.dataset.num !== undefined || el.type === "number") { const n = parseFloat(el.value); return isNaN(n) ? 0 : n; }
  if (el.dataset.nullable !== undefined && el.value === "") return null;
  return el.value;
}
// attribute helpers
const bindA = (path, num) => `data-path="${path}"${num ? " data-num" : ""}`;
function inp(path, v, opts = {}) {
  const t = opts.type || (typeof v === "number" ? "number" : "text");
  return `<input type="${t}" ${bindA(path, t === "number")} value="${esc(v ?? "")}" ${opts.ph ? `placeholder="${esc(opts.ph)}"` : ""} ${opts.attr || ""} style="${opts.style || ""}">`;
}
function sel(path, v, options, opts = {}) {
  const o = options.map(x => Array.isArray(x) ? x : [x, x]);
  return `<select ${bindA(path, opts.num)} ${opts.attr || ""}>${opts.blank !== undefined ? `<option value="">${esc(opts.blank)}</option>` : ""}${o.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v ?? "") ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
}
function para(t) {
  if (!t) return "";
  return t.split("\n").map(l => l.trim()).filter(Boolean).map(l => l.startsWith("• ") ? `<div style="padding-left:12px">• ${esc(l.slice(2))}</div>` : `<p style="margin:0 0 5px">${esc(l)}</p>`).join("");
}

// ---------- persistence ----------
let saveTimer = null;
function save(now) {
  if (!S.char) return;
  const c = S.char;
  c._updated = Date.now();
  syncHomebrew(c);
  const p = DB.putChar(JSON.parse(JSON.stringify(c)));   // write immediately (phone apps can be closed any moment)
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => { if (S.char === c) { c._summary = derive(c).summary; await DB.putChar(JSON.parse(JSON.stringify(c))); Folder.push(c); } }, 600);
  Sync.soon();
  return now ? p : undefined;
}
async function loadChars() { S.chars = await storeListChars(); }
async function openChar(id, view) {
  S.char = await DB.getChar(id);
  if (!S.char) return toast("Character not found");
  migrate(S.char);
  if (typeof syncBeastImgs === "function" && await syncBeastImgs(S.char)) save();
  S.view = view || (S.char.levels.length ? "sheet" : "builder"); S.tab = "basics"; S.mtab = "combat"; render();
}
function migrate(c) {
  if (c.species?.id === "aasimar" && c.species.choice) c.species.choice = "";   // the revelation form is now picked per use
  const d = newChar(); for (const k in d) if (c[k] === undefined) c[k] = d[k]; for (const k in d.play) if (c.play[k] === undefined) c.play[k] = d.play[k];
  if (c.langExtra === undefined) {   // old free-text languages -> standard picks + extras
    const parts = String(c.languages || "").split(/[,;]/).map(x => x.trim()).filter(x => x && !/^common$/i.test(x));
    const std = parts.filter(p => LANG_STANDARD.some(l => l.toLowerCase() === p.toLowerCase())).slice(0, 2);
    c.pools ||= {}; if (!c.pools.langOrigin) c.pools.langOrigin = std;
    c.langExtra = parts.filter(p => !std.includes(p)).join(", ");
  }
  c.optChoices ||= {};
}

// ---------- images ----------
function pickImage(cb, maxSize = 900) {
  const f = document.createElement("input"); f.type = "file"; f.accept = "image/*";
  f.onchange = () => {
    const file = f.files[0]; if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const mk = (m, q) => { const s = Math.min(1, m / Math.max(img.width, img.height)); const cv = document.createElement("canvas"); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); return cv.toDataURL("image/jpeg", q); };
        cb(mk(maxSize, .87), mk(96, .8));
      };
      img.src = r.result;
    };
    r.readAsDataURL(file);
  };
  f.click();
}

// ---------- render dispatch ----------
// keep scroll positions across a re-render: elements with data-sk, plus every scrolled box inside the open window (modal)
function keepScroll(fn) {
  const key = (e, i) => e.dataset.sk || e.id || (String(e.className || "").trim().split(/\s+/)[0] || e.tagName) + ":" + i;
  const scan = () => { const out = [], seen = {}; document.querySelectorAll("[data-sk]").forEach(e => out.push(e));
    const box = document.getElementById("modal-box"); if (box && !box.closest(".hidden")) box.querySelectorAll("*").forEach(e => { if (e.scrollHeight > e.clientHeight + 2 && !e.dataset.sk) out.push(e); });
    return out.map(e => { const c = String(e.className || "").trim().split(/\s+/)[0] || e.tagName; seen[c] = (seen[c] || 0) + 1; return [key(e, seen[c]), e]; }); };
  const m = {}; scan().forEach(([k, e]) => { if (e.scrollTop) m[k] = e.scrollTop; });
  fn();
  scan().forEach(([k, e]) => { if (m[k] != null) e.scrollTop = m[k]; });
}
function render() { keepScroll(renderInner); }
function renderInner() {
  const nav = $("#topnav");
  if (S.char && S.view !== "home") {
    const tabs = [["builder", "✎ Build"], ["sheet", "▶ Play"], ["print", "⎙ Print/PDF"]];
    if (typeof Party !== "undefined" && Party.joined && Party.joined.charId === S.char.id) tabs.splice(2, 0, ["table", `⚔ Battlemap${Party.mapNew ? ' <span class="pdot"></span>' : ""}`]);
    nav.innerHTML = tabs.map(([v, l]) => `<button class="${S.view === v ? "on" : ""}" data-act="view" data-v="${v}">${l}</button>`).join("") + `<span class="muted small navname" style="align-self:center;margin-left:8px">${esc(S.char.name)}</span>`;
  } else nav.innerHTML = "";
  document.body.classList.toggle("printmode", S.view === "print");
  const m = $("#main");
  const y = window.scrollY;
  if (S.view === "home") m.innerHTML = renderHome();
  else if (S.view === "builder") m.innerHTML = renderBuilder();
  else if (S.view === "sheet") m.innerHTML = renderSheet();
  else if (S.view === "print") m.innerHTML = renderPrint();
  else if (S.view === "table") { Party.mapNew = false; m.innerHTML = renderPartyTable(); }
  window.scrollTo(0, y);
  if (S.view === "table") { bindPartyMap(); drawPartyMap(); }
  if (S.view === "sheet") fitHeroName();
  if (S.view === "home") rowArrows();
  updateEnergyBar();
  if (typeof renderPartyChip === "function") renderPartyChip();
  renderModal();
  if (typeof Dice !== "undefined") Dice.sync();
}

// ---------- looks: dark / light / sci-fi ----------
const THEME_ICON = { dark: "☾", light: "☀", scifi: "⌬" };
function applyTheme(t) {
  if (!THEME_ICON[t]) t = "dark";
  document.documentElement.dataset.theme = t;
  const b = document.getElementById("themebtn"); if (b) { b.textContent = THEME_ICON[t]; b.title = "Look: " + { dark: "dark", light: "light", scifi: "sci-fi" }[t] + " — tap to switch"; }
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t === "scifi" ? "#050b14" : "#8e1f1f";
  if (t === "scifi" && !document.getElementById("scififont")) {
    const l = document.createElement("link"); l.id = "scififont"; l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=Orbitron:wght@500;700;800&family=Rajdhani:wght@500;600;700&display=swap"; document.head.appendChild(l);
  }
}
// sci-fi look: hit points as an energy bar along the left edge of the screen
function updateEnergyBar() {
  const el = document.getElementById("energybar"); if (!el) return;
  const on = document.documentElement.dataset.theme === "scifi" && S.view === "sheet" && S.char && S.char.levels.length;
  el.classList.toggle("hidden", !on); document.body.classList.toggle("hasenergy", !!on);
  if (!on) return;
  const D = derive(S.char), P = S.char.play, hp = Math.max(0, Math.min(P.hp ?? D.hpMax, D.hpMax)), pct = D.hpMax ? 100 * hp / D.hpMax : 0;
  el.classList.toggle("low", pct <= 50); el.classList.toggle("zero", hp <= 0);
  // one segment per hit point (temporary HP light up the empty ones above)
  const tmp = +P.temp || 0, segs = n => Array.from({ length: D.hpMax }, (_, i) => `<i class="${i < hp ? "on" : i < hp + tmp ? "tmp" : ""}"></i>`).join("");
  const tr = el.querySelector(".ebtrack"); tr.innerHTML = segs(); tr.classList.toggle("dense", D.hpMax > 120);
  const bar = document.querySelector(".hpbar"); if (bar) { bar.classList.add("segs"); bar.innerHTML = segs(); bar.classList.toggle("dense", D.hpMax > 80); bar.classList.toggle("low", pct <= 50); }
  el.querySelector(".ebtxt").innerHTML = `<b>${hp}</b><span>${D.hpMax}</span>${P.temp ? `<i>+${P.temp}</i>` : ""}`;
}
// shrink a long character name until it fits on one line (not below 14px; then it wraps)
function fitHeroName() {
  const h = document.querySelector(".hero h2"); if (!h) return;
  h.style.fontSize = ""; h.style.whiteSpace = "nowrap";
  let fs = parseFloat(getComputedStyle(h).fontSize);
  while (h.scrollWidth > h.clientWidth + 1 && fs > 14) { fs -= 1; h.style.fontSize = fs + "px"; }
  if (h.scrollWidth > h.clientWidth + 1) h.style.whiteSpace = "";
}
window.addEventListener("resize", () => { if (S.view === "sheet") fitHeroName(); if (S.view === "home") rowArrows(); });
// class rows: show the ‹ › buttons only on rows that are wider than the screen
function rowArrows() { document.querySelectorAll(".crow .ccwrap").forEach(w => { const t = w.querySelector(".crtrack"); w.classList.toggle("fits", !t || t.scrollWidth <= t.clientWidth + 2); }); }
// ---------- HOME ----------
const charCard = c => `<div class="card charcard" data-act="open" data-id="${esc(c.id)}">
      ${c.thumb ? ((c.alts || []).length ? `<span class="ccthumb">${portraitCollage({ portrait: c.thumb, alts: c.alts }, "")}</span>` : `<img src="${c.thumb}">`) : `<div class="ph">🛡</div>`}
      <div class="grow"><b>${esc(c.name)}</b><div class="muted small">${esc(c.summary || "")}</div></div>
    </div>`;
function homeMode() { try { return localStorage.getItem("homeView") || "tiles"; } catch (e) { return "tiles"; } }
// ---- groups: a character can be in several (Good, Evil, Sword Coast …); the flag bar picks which one is shown ----
function charGroups(c) { return Array.isArray(c.groups) ? c.groups.filter(Boolean) : (c.group ? [c.group] : []); }
function allGroupNames() { return [...new Set(S.chars.flatMap(charGroups))].sort((a, b) => a.localeCompare(b)); }
function shownGroup() { let g = ""; try { g = localStorage.getItem("homeGroup") || ""; } catch (e) { } return g && (g === "__none" ? S.chars.some(c => !charGroups(c).length) : allGroupNames().includes(g)) ? g : ""; }
function shownChars() { const g = shownGroup(); return !g ? S.chars : g === "__none" ? S.chars.filter(c => !charGroups(c).length) : S.chars.filter(c => charGroups(c).includes(g)); }
const GROUP_HUES = { good: 210, evil: 0, bad: 0, villains: 0, heroes: 210, neutral: 40, party: 140, npcs: 280, npc: 280 };
function groupHue(n) { const k = String(n).trim().toLowerCase(); if (GROUP_HUES[k] != null) return GROUP_HUES[k]; let h = 0; for (const ch of String(n)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
function renderGroupFlags() {
  const names = allGroupNames(); if (!names.length || !S.chars.length) return "";
  const g = shownGroup(), loose = S.chars.filter(c => !charGroups(c).length).length;
  const flag = (k, label, n, hue) => `<button class="gflag ${g === k ? "on" : ""}" data-act="showGroup" data-g="${esc(k)}" ${hue != null ? `style="--gh:${hue}"` : ""}><span>${esc(label)}</span><small>${n}</small></button>`;
  return `<div class="gflags">${flag("", "All", S.chars.length)}${names.map(n => flag(n, n, S.chars.filter(c => charGroups(c).includes(n)).length, groupHue(n))).join("")}${loose ? flag("__none", "No group", loose) : ""}
    ${g && g !== "__none" ? `<button class="ghost small gfedit" data-act="groupEdit" data-g="${esc(g)}" title="Rename this group or change who is in it">✎ Edit group</button>` : ""}</div>`;
}
// one tile (picture, name, class · level); used by the tile view and the class rows
function charTile(c, pick) { const img = c.portrait || c.thumb; if (typeof pick !== "object") pick = null;   // .map(charTile) passes the index
  return `<div class="ctwrap ${pick ? "tpick" + (pick.on ? " on" : "") : ""}" data-act="${pick ? "grpTile" : "open"}" data-id="${esc(c.id)}" title="${esc(c.name || "")}"><div class="ctile">${pick ? `<span class="pickmark">✓</span>` : ""}${img ? portraitCollage(c.portrait ? c : { portrait: img }, "") : `<div class="ccph">🛡</div>`}
    <span class="ctcls ctname">${esc(c.name || "")}</span><span class="ctcls">${esc(c.cls ? c.cls + (c.multi ? " +" : "") : "—")} · ${c.lvl}</span></div></div>`; }
// class rows: one row of tiles per class, each row scrolls sideways when it has more than fit
function renderCharCards() {
  if (!S.chars.length) return `<p class="muted">No characters yet — create one!</p>`;
  const rows = []; sortedByClass().forEach(c => { const k = c.cls || ""; let r = rows[rows.length - 1]; if (!r || r.cls !== k) rows.push(r = { cls: k, list: [] }); r.list.push(c); });
  return rows.map((r, i) => `<div class="crow"><div class="crowhead"><b>${esc(r.cls || "No class yet")}</b><span class="muted small">${r.list.length}</span></div>
    <div class="ccwrap"><button class="ghost ccnav prev" data-act="ccScroll" data-row="${i}" data-d="-1" aria-label="Back">‹</button><div class="cctrack crtrack" id="crtrack${i}">${r.list.map(charTile).join("")}</div><button class="ghost ccnav next" data-act="ccScroll" data-row="${i}" data-d="1" aria-label="Forward">›</button></div></div>`).join("");
}
// all profile pictures of a character as one picture: 1 = normal, 2 = split diagonally, 3–4 = collage
function portraitCollage(c, fallback) {
  const imgs = [c.portrait, ...(c.alts || [])].filter(Boolean).slice(0, 4);
  if (!imgs.length) return fallback;
  if (imgs.length === 1) return `<img src="${imgs[0]}" alt="" loading="lazy">`;
  if (imgs.length === 2) return `<div class="collage split"><img src="${imgs[0]}" alt="" loading="lazy"><span class="halfwrap"><img src="${imgs[1]}" alt="" loading="lazy" class="half"></span></div>`;
  return `<div class="collage n${imgs.length}">${imgs.map(s => `<img src="${s}" alt="" loading="lazy">`).join("")}</div>`;
}
function sortedByClass() { return shownChars().slice().sort((a, b) => (a.cls ? 0 : 1) - (b.cls ? 0 : 1) || (a.cls || "").localeCompare(b.cls || "") || (a.name || "").localeCompare(b.name || "")); }
// tile view: three pictures per row, name top left, class bottom centre
function renderCharTiles() {
  if (!S.chars.length) return `<p class="muted">No characters yet — create one!</p>`;
  return `<div class="ctiles">${sortedByClass().map(charTile).join("")}</div>`;
}
function openGroups() { try { return JSON.parse(localStorage.getItem("openGroups") || "[]"); } catch (e) { return []; } }
// list view: with "All" shown, characters are folded into their groups (a character in two groups shows in both); with one group picked, just that group
function renderCharGroups() {
  if (!S.chars.length) return `<p class="muted">No characters yet — create one!</p>`;
  if (shownGroup()) return `<div class="chars">${shownChars().map(charCard).join("")}</div>`;
  const names = allGroupNames(), open = openGroups();
  const loose = S.chars.filter(c => !charGroups(c).length);
  return `${names.map(n => { const m = S.chars.filter(c => charGroups(c).includes(n)), on = open.includes(n); return `<div class="card cgroup ${on ? "on" : ""}">
      <div class="cghead" data-act="groupToggle" data-g="${esc(n)}"><span class="cgarrow">${on ? "▾" : "▸"}</span><div class="grow"><b class="cgname">${esc(n)}</b><div class="muted small">${m.length} character${m.length === 1 ? "" : "s"}</div></div>
        <div class="cgfaces">${m.map(c => c.thumb ? `<img src="${c.thumb}" title="${esc(c.name)}">` : `<span class="ph" title="${esc(c.name)}">${esc((c.name || "?").slice(0, 1))}</span>`).join("")}</div>
        <button class="ghost small" data-act="groupEdit" data-g="${esc(n)}" title="Rename or change members">✎</button></div>
      ${on ? `<div class="chars" style="margin-top:12px">${m.map(charCard).join("")}</div>` : ""}</div>`; }).join("")}
    <div class="chars">${loose.map(charCard).join("")}</div>`;
}
function renderHome() {
  const W = S.wiki; const np = Object.keys(W.pages || {}).length, ns = Object.keys(W.spells || {}).length;
  const imp = S.ui.import || {}; const st = S.settings || {};
  const syncOn = Sync.enabled();
  return `
  <div class="card"><div class="row"><h2 style="margin:0">Your characters</h2><span class="viewtog" title="How to show your characters"><button class="small ${homeMode() === "tiles" ? "on" : ""}" data-act="homeMode" data-v="tiles" title="Tiles">▦ Tiles</button><button class="small ${homeMode() === "cards" ? "on" : ""}" data-act="homeMode" data-v="cards" title="One row per class, scroll sideways">☷ Rows</button><button class="small ${homeMode() === "list" ? "on" : ""}" data-act="homeMode" data-v="list" title="List">☰ List</button></span><button class="right" data-act="new">+ New</button><button class="ghost" data-act="importJson">⤒ Import</button><button class="ghost" data-act="exportAll" title="Save all characters in one file (Import reads it back)">⤓ Export all</button><button class="ghost" data-act="groupEdit" data-g="" title="Put characters together in a named group">🗂 New group</button></div></div>
  ${renderGroupFlags()}
  ${homeMode() === "cards" ? renderCharCards() : homeMode() === "tiles" ? renderCharTiles() : renderCharGroups()}
  ${typeof renderSharedFolders === "function" ? renderSharedFolders() : ""}
  <p class="small muted" style="margin:4px 2px 14px">${S.server ? "Characters are also saved as files in the <b>characters</b> folder on this PC." : "Characters are saved in this app on this device."} ${typeof GitSync !== "undefined" && GitSync.enabled() ? "Synced with GitHub (" + esc(GitSync.cfg().repo) + "). " : ""}To move one to another device: open it → <b>⤓ Export</b>, send the file, then <b>Import</b> it there.</p>

  <div class="card" style="margin-top:20px">
    <h3>Google Drive sync <span class="chip">optional</span></h3>
    ${syncOn ? `<p>Sync is <b>on</b>: ${esc(Sync.msg || Sync.status)}</p>
      <div class="row"><button data-act="syncNow">Sync now</button>${Sync.status === "signin" || Sync.status === "error" ? `<button data-act="syncConnect">Reconnect Google</button>` : ""}<button class="ghost" data-act="syncOff">Turn off</button></div>` :
      `<p class="small">Keeps characters (and the rules text) in sync between your laptop and phone, using a hidden app folder in your Google Drive. Needs a one-time Google Client ID — see <b>SETUP-PHONE.md</b>.</p>
      <div class="row"><input id="clientId" placeholder="Google OAuth Client ID (…apps.googleusercontent.com)" value="${esc(st.clientId || window.GOOGLE_CLIENT_ID || "")}" style="flex:1;min-width:240px"><button data-act="syncConnect">Connect Google Drive</button></div>
      ${Sync.status === "error" ? `<p class="warn small">${esc(Sync.msg)}</p>` : ""}`}
  </div>

  ${typeof gitSyncCard === "function" ? gitSyncCard() : ""}

  <div class="card">
    <h3>Rules text (wiki data)</h3>
    <p>${np ? `<b>${np}</b> pages and <b>${ns}</b> spells from ${esc(W.source || "the wiki")} (imported ${esc(W.imported || "?")}).` : `No rules text loaded yet. Everything works without it (all rules and numbers are built in), but feature, feat and spell <b>descriptions</b> come from the wiki.`}
    ${syncOn ? " It syncs to your other devices automatically." : ""}</p>
    ${S.server ? (imp.running ? `<div class="progress"><div style="width:${imp.total ? Math.round(100 * imp.done / imp.total) : 3}%"></div></div><p class="small muted">${esc(imp.msg)} (${imp.done}/${imp.total})</p>` :
      `<div class="row"><button data-act="runImport">${np ? "Update" : "Import"} from dnd2024.wikidot.com</button>${np ? `<button class="ghost" data-act="runImport" data-refresh="1">Re-download everything</button>` : ""}</div>`)
      : `<p class="small muted">New rules text comes from the laptop: update it there, then either upload the <code>wiki.enc</code> it creates (🔒 button) to your GitHub repo — the app finds it by itself — or load the <code>wiki.json</code> file here directly:</p>`}
    ${S.ui.wikiEnc && S.ui.wikiEncState === "locked" ? `<div class="lvl" style="margin:8px 0"><b>${np ? "Newer rules text available" : "Rules text available"}</b> <span class="small muted">(password protected${S.ui.wikiEnc.imported ? ", from " + esc(S.ui.wikiEnc.imported) : ""})</span>
      <div class="row" style="margin-top:6px"><input id="wikiPw" type="password" placeholder="Password" autocomplete="current-password"><label class="small"><input type="checkbox" id="wikiPwRem" checked> remember on this device</label><button data-act="wikiUnlock">Unlock</button></div></div>` : ""}
    <div class="row" style="margin-top:6px"><button class="ghost small" data-act="loadWikiFile">Load wiki.json file…</button>
      ${np ? `<button class="ghost small" data-act="wikiEncExport" title="Encrypted copy of the rules text to upload to your GitHub repo">🔒 Create wiki.enc for GitHub…</button>` : ""}</div>
    ${imp.error ? `<p class="warn">${esc(imp.error)}</p>` : ""}
  </div>
  <p class="small muted" style="text-align:center;margin:18px 0 30px">App version ${APP_VERSION} · <a href="#" data-act="updateApp">Check for updates</a></p>`;
}
async function pollImport() {
  const st = await (await fetch("api/import", { cache: "no-store" })).json(); S.ui.import = st;
  if (S.view === "home") render();
  if (st.running) setTimeout(pollImport, 800);
  else if (!st.error) { const w = await (await fetch("api/wiki", { cache: "no-store" })).json(); await storeSetWiki(w); if (S.view === "home") render(); toast("Rules text ready"); }
}

// ---------- BUILDER ----------
const TABS = [["basics", "1 · Basics"], ["species", "2 · Species"], ["background", "3 · Background"], ["abilities", "4 · Abilities"], ["levels", "5 · Class & Levels"], ["spells", "6 · Spells"], ["equipment", "7 · Equipment"], ["extra", "8 · Extra features"], ["story", "9 · Story & Notes"]];
function renderBuilder() {
  const c = S.char, D = derive(c);
  const body = { basics: bBasics, species: bSpecies, background: bBackground, abilities: bAbilities, levels: bLevels, spells: bSpells, equipment: bEquipment, extra: bExtra, story: bStory }[S.tab](c, D);
  const i = TABS.findIndex(t => t[0] === S.tab);
  return `<div class="card"><div class="row"><div class="grow"><h2 style="margin:0">${esc(c.name)}</h2><div class="muted">${esc(D.summary)}</div></div>
    <button class="ghost" data-act="levelup">⬆ Level up</button><button data-act="view" data-v="sheet">Open play sheet ▶</button></div></div>
  <div class="tabs">${TABS.map(([k, l]) => `<button class="${S.tab === k ? "on" : ""}" data-act="tab" data-t="${k}">${l}</button>`).join("")}</div>
  ${D.warnings.length ? `<div class="card warn">${D.warnings.map(esc).join("<br>")}</div>` : ""}
  ${body}
  <div class="row" style="margin:14px 0 30px">${i > 0 ? `<button class="ghost" data-act="tab" data-t="${TABS[i - 1][0]}">← ${TABS[i - 1][1]}</button>` : ""}
  ${i < TABS.length - 1 ? `<button class="right" data-act="tab" data-t="${TABS[i + 1][0]}">${TABS[i + 1][1]} →</button>` : `<button class="right" data-act="view" data-v="sheet">Done → Play sheet</button>`}</div>`;
}

// optional pictures for aspects you switch on a rest (Lunar phase, Land type, Vestige form …)
function aspectImgEditor(c, D) {
  const list = (D.restChoices || []).filter(r => r.ch.reset), m = c.aspectImgs || {};
  const bf = typeof buffFeatures === "function" ? buffFeatures(D) : [];
  const slot = (k, label, on) => { const img = m[k]; return `<div class="aspimg ${on ? "on" : ""}">${img ? `<img src="${img}" data-act="aspImg" data-k="${esc(k)}" title="Change picture">` : `<button class="ghost aspadd" data-act="aspImg" data-k="${esc(k)}">＋ 🖼</button>`}
        <span class="small">${esc(label)}</span>${img ? `<a href="#" class="small" data-act="aspImgDel" data-k="${esc(k)}">remove</a>` : ""}</div>`; };
  const tr = bf.length ? `<h3 style="margin-top:14px">Pictures for transformations <span class="small muted" style="text-transform:none;font-weight:400">(optional)</span></h3>
    <p class="small muted">Shown on the play sheet while the transformation is active (e.g. Form of Dread, Celestial Revelation).</p>
    <div class="aspimgs">${bf.map(n => slot("buff|" + n, n, buffsOn(c, "self").some(b => b.spell === n))).join("")}</div>` : "";
  const forms = (c.pools?.wildForms || []).slice(0, D.pools?.wildForms?.max || 0);
  const ws = forms.length ? `<h3 style="margin-top:14px">Pictures for your Wild Shape forms <span class="small muted" style="text-transform:none;font-weight:400">(optional)</span></h3>
    <p class="small muted">Shown on the play sheet while you are in that form.</p>
    <div class="aspimgs">${forms.map(n => { const own = (c.aspectImgs || {})["beastOwn|" + n], sh = beastImgShared(n, c), on = buffsOn(c, "self").some(b => b.spell === "Wild Shape" && b.mode === n);
      return `<div class="aspimg ${on ? "on" : ""}">${own ? `<img src="${own}" data-act="beastImgSet" data-n="${esc(n)}" title="Change picture">` : sh ? `<img src="${sh}" class="shared" data-act="beastImgSet" data-n="${esc(n)}" title="Shared picture — tap to use your own">` : `<button class="ghost aspadd" data-act="beastImgSet" data-n="${esc(n)}">＋ 🖼</button>`}
        <span class="small">${esc(n)}</span>${own ? `<a href="#" class="small" data-act="beastImgDel" data-n="${esc(n)}">remove</a>` : sh ? `<span class="small muted">shared</span>` : ""}</div>`; }).join("")}</div>
    <p class="small muted">Pictures here are only for this character. Shared pictures for all your druids are set in Class &amp; Levels → Wild Shape forms → ▸ details; this character's own picture wins over a shared one.</p>` : "";
  if (!list.length) return tr + ws;
  return tr + ws + `<h3 style="margin-top:14px">Pictures for each aspect <span class="small muted" style="text-transform:none;font-weight:400">(optional)</span></h3>
    <p class="small muted">The play sheet shows the picture of the aspect you chose on your last rest; without one it shows your normal portrait.</p>` + list.map(r => `<p style="margin:8px 0 4px"><b>${esc(r.ch.label)}</b> <span class="small muted">${esc(r.sub.name)}</span></p>
    <div class="aspimgs">${r.ch.options.map(o => { const k = r.ch.key + "|" + o, img = m[k];
      return `<div class="aspimg ${o === r.pick ? "on" : ""}">${img ? `<img src="${img}" data-act="aspImg" data-k="${esc(k)}" title="Change picture">` : `<button class="ghost aspadd" data-act="aspImg" data-k="${esc(k)}">＋ 🖼</button>`}
        <span class="small">${esc(o)}</span>${img ? `<a href="#" class="small" data-act="aspImgDel" data-k="${esc(k)}">remove</a>` : ""}</div>`; }).join("")}</div>`).join("");
}
function bBasics(c, D) {
  const ph = c.phys;
  return bBuildsCard(c) + `<div class="grid g2">
  <div class="card"><h3>Identity</h3>
    <div class="grid g2"><label>Character name<br>${inp("name", c.name, { style: "width:100%" })}</label><label>Player<br>${inp("player", c.player, { style: "width:100%" })}</label></div>
    <h3 style="margin-top:14px">Physical</h3>
    <div class="grid g3">${[["age", "Age"], ["height", "Height"], ["weight", "Weight"], ["eyes", "Eyes"], ["hair", "Hair"], ["skin", "Skin"], ["alignment", "Alignment"]].map(([k, l]) => `<label>${l}<br>${inp("phys." + k, ph[k], { style: "width:100%" })}</label>`).join("")}</div>
    <h3 style="margin-top:14px">Languages</h3>
    <p style="margin:4px 0">You know: ${(D.languages || ["Common"]).map(l => `<span class="chip">${esc(l)} <span class="muted small">· ${esc((D.langFrom || {})[l] || "")}</span></span>`).join(" ")}</p>
    <p class="small muted" style="margin:2px 0 6px">2024 rules: everyone knows Common + 2 standard languages (chosen here). Some classes add more — Rogue (Thieves' Cant + 1), Druid (Druidic), Ranger level 2 (Deft Explorer: 2) — those are picked in Class &amp; Levels. Anything from your DM, a feat or an item goes into "Other languages".</p>
    ${poolPicker("langOrigin", D, c)}
    <label class="small">Other languages (from your DM, feats, items…)<br>${inp("langExtra", c.langExtra || "", { style: "width:100%", ph: "e.g. Sylvan, Infernal" })}</label>
    <label>Other proficiencies / notes<br>${inp("otherProfs", c.otherProfs, { style: "width:100%" })}</label>
  </div>
  <div class="card"><h3>Character image</h3>
    ${c.portrait ? `<img src="${c.portrait}" style="max-width:100%;max-height:380px;border-radius:8px;display:block;margin-bottom:8px">` : `<p class="muted">No image yet.</p>`}
    <div class="row"><button data-act="img" data-k="portrait">Upload portrait</button>${c.portrait ? `<button class="ghost" data-act="cropThumb">✂ Adjust thumbnail</button><button class="ghost" data-act="imgdel" data-k="portrait">Remove</button>` : ""}
      ${c.thumb ? `<span class="small muted">Thumbnail:</span><img src="${c.thumb}" style="width:48px;height:48px;border-radius:8px;object-fit:cover">` : ""}</div>
    <p class="small muted">Shown on the sheet and on page 1 of the PDF. A tall image (2:3) fits best.</p>
    ${altPortraitStrip(c)}
    ${aspectImgEditor(c, D)}
  </div></div>
  <div class="card"><h3>Delete character</h3><div class="row"><span class="small muted">Removes this character on all synced devices. Tip: use Export .json on the Print/PDF page first if you want a backup.</span><button class="danger right" data-act="deleteChar">🗑 Delete ${esc(c.name)}</button></div></div>`;
}

function bSpecies(c, D) {
  const sp = SPECIES[c.species.id];
  const card = ([k, s]) => `
    <div class="pick ${c.species.id === k ? "on" : ""}" data-act="setSpecies" data-id="${k}"><b>${s.name}</b><span class="small muted">${s.size} · Speed ${s.speed}${s.note ? " · " + s.note : ""}${s.darkvision ? " · Darkvision " + s.darkvision : ""}</span>
    <div class="small">${Object.values(s.traits).flat().join(", ")}</div>${s.src ? `<div class="small muted">${esc(s.src)}</div>` : ""}</div>`;
  const all = Object.entries(SPECIES), showOld = S.ui.oldSpecies || SPECIES[c.species.id]?.legacy;
  let h = `<div class="card"><h3>Choose a species</h3><p class="small muted" style="margin:0 0 6px">Player's Handbook (2024)</p><div class="grid gauto">${all.filter(([, s]) => !s.legacy).map(card).join("")}</div>
    <h3 style="margin-top:14px;cursor:pointer" data-act="toggleOldSpecies">${showOld ? "▾" : "▸"} More species from older books <span class="small muted">(${all.filter(([, s]) => s.legacy).length} — Hexblood, Warforged, Genasi, Tabaxi…; no ability score increases, those come from your background)</span></h3>
    ${showOld ? `<div class="grid gauto">${all.filter(([, s]) => s.legacy).sort((a, b) => a[1].name.localeCompare(b[1].name)).map(card).join("")}</div>` : ""}</div>`;
  if (!sp) return h;
  const slug = speciesSlug(sp);
  h += `<div class="card"><h3>${sp.name} options</h3>`;
  if (sp.choice) h += lineageTable(c, sp, slug);
  h += `<div class="row" style="margin-top:8px">`;
  if (sp.size.includes(" or ")) h += `<label>Size: ${sel("species.size", c.species.size || "Medium", sp.size.split(" or "))}</label>`;
  h += `</div>`;
  if (sp.pools) for (const pk in sp.pools) h += poolPicker(pk, D, c);
  if (sp.skillChoice) h += poolPicker("spSkills", D, c);
  if (sp.skills) h += `<p class="small"><b>Skill proficiency:</b> ${sp.skills.join(", ")}</p>`;
  if (sp.note) h += `<p class="small"><b>Movement:</b> ${esc(sp.note)}</p>`;
  if (sp.legacy) h += `<p class="small muted">From ${esc(sp.src)}, used with 2024 rules: ability score increases come from your background.</p>`;
  if (sp.extraOriginFeat) h += `<div style="margin-top:10px"><b>Versatile:</b> choose an origin feat ${featSelect("speciesFeat", c.speciesFeat, ["origin"])}${featPicks("speciesFeat", c.speciesFeat, D)}</div>`;
  if (sp.spellAbility) h += `<p><label><b>Spellcasting ability for these spells:</b> ${sel("species.spellAbil", c.species.spellAbil || "", [["int", "Intelligence"], ["wis", "Wisdom"], ["cha", "Charisma"]], { blank: "— choose —" })}</label>${D.speciesCast ? ` <span class="chip">Save DC ${D.speciesCast.dc} · Attack ${sgn(D.speciesCast.atk)}</span>` : ""}</p>`;
  if (sp.spells) h += `<p class="small"><b>Always known:</b> ${Object.entries(sp.spells).map(([lv, l]) => l.map(n => spellLink(n) + (+lv > 1 ? ` (level ${lv}+)` : "")).join(", ")).join(", ")}</p>`;
  if (S.ui.spellPeek) { const si = spellInfo(S.ui.spellPeek); h += `<div class="infobox"><div class="row"><b>${esc(S.ui.spellPeek)}</b>${si ? ` <span class="small muted">${si.level ? "Level " + si.level : "Cantrip"} ${esc(si.school)}</span>` : ""}<a href="#" class="right" data-act="spellPeek" data-v="">✕</a></div>${si ? `<div class="meta small">${esc([si.time && "Casting time: " + si.time, si.range && "Range: " + si.range, si.comp && "Components: " + si.comp, si.dur && "Duration: " + si.dur].filter(Boolean).join(" · "))}</div><div class="desc">${para(si.text)}</div>` : '<span class="muted small">Spell not in the imported rules text.</span>'}</div>`; }
  h += `</div><div class="card"><h3>Traits</h3>${Object.entries(sp.traits).map(([lv, ts]) => ts.map(t => `<details><summary><b>${t}</b>${+lv > 1 ? ` <span class="muted small">(level ${lv})</span>` : ""}</summary><div class="desc">${para(lookup(t, slug ? [slug] : [])) || '<span class="muted">No description imported.</span>'}</div></details>`).join("")).join("")}</div>`;
  return h;
}

function spellLink(n) { return `<a href="#" class="spl ${S.ui.spellPeek === n ? "on" : ""}" data-act="spellPeek" data-v="${esc(n)}">${esc(n)}</a>`; }
function lineageTable(c, sp, slug) {
  const ch = sp.choice, cur = c.species.choice;
  if (sp.byChoice) {
    const lv = [...new Set(Object.values(sp.byChoice).flatMap(o => Object.keys(o.spells || {})))].sort((a, b) => a - b);
    return `<p style="margin:4px 0"><b>${esc(ch.label)}</b> <span class="small muted">— tap a row to choose; tap a spell to read it</span></p>
      <div style="overflow-x:auto"><table class="lintable"><tr><th></th><th>${esc(ch.label.replace(/^(Elven|Gnomish|Fiendish) /, ""))}</th>${lv.map(l => `<th>Level ${l}</th>`).join("")}<th>Also</th></tr>
      ${ch.opts.map(o => { const x = sp.byChoice[o] || {}; const extra = [x.darkvision && `Darkvision ${x.darkvision} ft`, x.speed && `Speed ${x.speed} ft`, x.resist && `Resistance: ${x.resist.join(", ")}`].filter(Boolean).join("; ");
        return `<tr class="${cur === o ? "on" : ""}" data-act="setLineageRow" data-v="${esc(o)}" style="cursor:pointer"><td><input type="radio" name="lin" data-act="setLineage" value="${esc(o)}" ${cur === o ? "checked" : ""}></td><td><b>${esc(o)}</b></td>${lv.map(l => `<td>${((x.spells || {})[l] || []).map(spellLink).join(", ") || "—"}</td>`).join("")}<td class="small">${esc(extra) || "—"}</td></tr>`; }).join("")}
      </table></div>`;
  }
  const open = S.ui.linInfo;
  return `<p style="margin:4px 0"><b>${esc(ch.label)}</b></p>${ch.opts.map(o => `<div class="fprow ${cur === o ? "on" : ""}"><label><input type="radio" name="lin" data-act="setLineage" value="${esc(o)}" ${cur === o ? "checked" : ""}> <b>${esc(o)}</b></label>
    <a href="#" class="info ${open === o ? "on" : ""}" data-act="linInfo" data-v="${esc(o)}">ⓘ</a>${open === o ? `<div class="infobox" style="width:100%"><div class="desc">${para(lookup(o.replace(/\s*\(.*\)$/, ""), slug ? [slug] : [])) || '<span class="muted">No description imported.</span>'}</div></div>` : ""}</div>`).join("")}`;
}
function abilTag(abil) { return abil ? `+1 ${abil.length === 6 ? "any" : abil.map(a => ABBR[a]).join("/")}` : ""; }
function featLabel(n) { const fi = featInfo(n); return n + (fi && fi.abil ? `  (${abilTag(fi.abil)})` : ""); }
// clickable feat list (like the invocation picker): groups by category and source book, ⓘ for details
function featSelect(path, f, cats) {
  const flt = S.ui.featFilter || "";
  const cat = featCatalog();
  const canFilter = cats.some(x => x === "general" || x === "boon");
  const id = path.replace(/[^\w]/g, "_");
  const tags = S.ui.featTags || [];
  const inCats = Object.values(cat).filter(e => cats.includes(e.cat));
  const all = inCats.filter(e => !canFilter || !flt || f?.name === e.name || (e.abil || []).includes(flt) || (FEATS[e.name]?.asi && flt))
    .filter(e => !tags.length || f?.name === e.name || featTags(e.name).some(t => tags.includes(t)));
  const open = S.ui.featInfo === id ? S.ui.featInfoName : null;
  const det = (n, tag) => open === n ? `<div class="infobox" style="width:100%"><div class="desc">${para(featDesc(n)) || '<span class="muted">No description imported.</span>'}</div></div>` : "";
  const detLink = n => `<a href="#" class="opttog" data-act="featInfoTog" data-id="${id}" data-v="${esc(n)}">${open === n ? "▾ hide" : "▸ details"}</a>`;
  const tagChips = n => featTags(n).map(t => `<span class="ftag">${esc((FEAT_THEMES.find(x => x[0] === t) || [, t])[1].split(" ")[0])}</span>`).join("");
  let h = `<div class="featpick">`;
  if (f?.name) h += `<div class="fprow on fpchosen"><span><b>Chosen:</b> <span class="chip acc">${esc(f.name)}</span>${path !== "__bg" ? ` <a href="#" class="small" data-act="pickFeat" data-p="${esc(path)}" data-v="">clear</a>` : ""}</span>${detLink(f.name)}${det(f.name)}</div>`;
  // shortlist: feats put aside to compare
  const short = FeatShort.get().filter(n => inCats.some(e => e.name === n));
  if (short.length) h += `<div class="fpshort"><div class="small"><b>📋 Your shortlist</b> <span class="muted">— compare, then select one</span></div>${short.map(n => `<div class="fprow ${f?.name === n ? "on" : ""}">
      <span><b>${esc(n)}</b> ${tagChips(n)}</span><span class="fpbtns">${f?.name === n ? '<span class="chip acc">selected</span>' : `<button class="small" data-act="pickFeat" data-p="${esc(path)}" data-v="${esc(n)}">Select</button>`}<button class="small ghost" data-act="featShort" data-v="${esc(n)}" title="Remove from shortlist">✕</button></span>${detLink(n)}${det(n)}</div>`).join("")}</div>`;
  h += `<div class="row small fthemes" style="margin:6px 0"><span class="muted">Show feats for:</span>${FEAT_THEMES.map(([k, l]) => `<span class="chip ${tags.includes(k) ? "acc" : ""}" style="cursor:pointer" data-act="featTag" data-t="${k}">${l}</span>`).join("")}${tags.length ? `<a href="#" class="small" data-act="featTag" data-t="">clear</a>` : ""}</div>`;
  if (canFilter) h += `<div class="row small" style="margin:6px 0"><span class="muted">Raises:</span>${["", ...ABILITIES].map(a => `<span class="chip ${flt === a ? "acc" : ""}" style="cursor:pointer" data-act="featFilterChip" data-a="${a}">${a ? ABBR[a] : "Any"}</span>`).join("")}</div>`;
  if (!all.length) h += `<p class="small muted">No feats match these filters.</p>`;
  h += `<div class="featlist" data-sk="fl-${id}">`;
  for (const c of cats) {
    const inCat = all.filter(e => e.cat === c); if (!inCat.length) continue;
    const bySrc = {}; inCat.forEach(e => (bySrc[e.source] ||= []).push(e));
    const srcs = Object.keys(bySrc).sort((a, b) => (a === "Player's Handbook" ? -1 : b === "Player's Handbook" ? 1 : a.localeCompare(b)));
    for (const src of srcs) {
      h += `<div class="fphead">${esc(FEAT_CATS[c] || c)}${srcs.length > 1 || src !== "Player's Handbook" ? ` <span class="muted">· ${esc(src)}</span>` : ""}</div>`;
      h += bySrc[src].sort((a, b) => a.name.localeCompare(b.name)).map(e => `<div class="fprow ${f?.name === e.name ? "on" : ""}">
        <label><input type="radio" name="fp_${id}" data-act="pickFeat" data-p="${esc(path)}" data-v="${esc(e.name)}" ${f?.name === e.name ? "checked" : ""}> <b>${esc(e.name)}</b>${e.abil ? ` <span class="small muted">${abilTag(e.abil)}</span>` : ""}${e.prereq ? ` <span class="small muted">· ${esc(e.prereq)}</span>` : ""} ${tagChips(e.name)}</label>
        <button class="small ghost fpstar ${FeatShort.get().includes(e.name) ? "on" : ""}" data-act="featShort" data-v="${esc(e.name)}" title="${FeatShort.get().includes(e.name) ? "Remove from shortlist" : "Put into shortlist"}">${FeatShort.get().includes(e.name) ? "★ listed" : "☆ list"}</button>
        ${detLink(e.name)}${det(e.name)}</div>`).join("");
    }
  }
  return h + `</div></div>`;
}
function pickOpts(spec, D) {
  if (Array.isArray(spec)) return spec;
  if (spec === "skills") return ALL_SKILLS;
  if (spec === "profSkills") return D.profSkills;
  if (spec === "skillsOrTools") return ALL_SKILLS.concat(TOOLS);
  if (spec === "artisanTools") return TOOLS.slice(0, 17);
  return [];
}
function featPicks(path, f, D) {
  if (!f || !f.name) return "";
  const fd = { ...(FEATS[f.name] || {}), abil: featInfo(f.name)?.abil || FEATS[f.name]?.abil }; let h = `<div class="row" style="margin-top:6px">`;
  if (fd.abil) h += `<label>+1 to ${sel(path + ".abil", f.abil, fd.abil.map(a => [a, ABILITY_NAMES[a]]), { blank: "— ability —" })}</label>`;
  for (const p of fd.picks || []) {
    if (path === "bgFeat" && p.key === "list" && f.presetList) continue;
    const opts = pickOpts(p.opts, D);
    if (p.count > 1) {
      const cur = f.picks?.[p.key] || [];
      h += `</div><div><b class="small">${p.label}</b> <span class="muted small">${cur.length}/${p.count}</span><div class="checks">${opts.map(o => `<label><input type="checkbox" data-act="featMulti" data-p="${path}" data-k="${p.key}" data-n="${p.count}" data-v="${esc(o)}" ${cur.includes(o) ? "checked" : ""} ${!cur.includes(o) && cur.length >= p.count ? "disabled" : ""}>${esc(o)}</label>`).join("")}</div></div><div class="row">`;
    } else h += `<label>${p.label}: ${sel(path + ".picks." + p.key, f.picks?.[p.key], opts.map(o => [o, ABILITY_NAMES[o] || o]), { blank: "—" })}</label>`;
  }
  if (fd.spellsNote && !FEAT_SPELLS[f.name]) h += `<span class="small muted">Spells: ${fd.spellsNote} — add them in the Spells tab under "Other".</span>`;
  return h + `</div>` + featSpellUI(path, f, D) + featProfUI(path, f, D) + (typeof gsCustomUI === "function" ? gsCustomUI(path, f, D) : "");
}

function poolOptions(pk, D) {
  if (pk.startsWith("skills:")) { const cl = CLASSES[pk.slice(7)]; return cl.skills.from; }
  const P = POOLS[pk]; if (!P) return [];
  const set = new Set(); (D.pools[pk]?.ctxs.length ? D.pools[pk].ctxs : [{}]).forEach(ctx => P.options(ctx).forEach(o => set.add(o)));
  return [...set];
}
function poolLabel(pk) { return pk.startsWith("skills:") ? CLASSES[pk.slice(7)].name + " skill proficiencies" : POOLS[pk]?.label || pk; }
const POOLS_WITH_INFO = new Set(["wildForms", "plans", "armorModel", "invocations", "metamagic", "maneuvers", "runes", "fightingStyle", "divineOrder", "primalOrder", "mastery"]);
const LANG_POOLS = new Set(["langOrigin", "langDeft", "langRogue"]);
function optChoiceUI(pk, o, c, D) {
  const spec = OPTION_CHOICES[o]; if (!spec) return "";
  const key = pk + "|" + o, ch = (c.optChoices || {})[key] || {}, path = "optChoices." + key;
  let h = `<div class="optchoice">`;
  if (spec.feat) h += `<b class="small">${esc(spec.label)}:</b>${featSelect(path + ".feat", ch.feat, spec.feat)}${featPicks(path + ".feat", ch.feat, D)}`;
  if (spec.cantrip) {
    const known = c.spells.filter(s => s.cls === spec.cantrip && (spellInfo(s.name)?.level ?? s.level) === 0).map(s => s.name);
    const opts = [...new Set(["Eldritch Blast", ...known])];
    h += `<label class="small"><b>${esc(spec.label)}:</b> ${sel(path + ".cantrip", ch.cantrip || "", opts, { blank: "— choose —" })}</label>`;
  }
  if (spec.text) h += `<label class="small"><b>${esc(spec.text)}:</b> ${inp(path + ".text", ch.text || "", { ph: spec.ph || "" })}</label>`;
  if (spec.note) h += `<span class="small muted">${esc(spec.note)}</span>`;
  return h + `</div>`;
}
// ---------- subclass overview: everything a subclass gives, at every level ----------
const WPROF_TXT = { martial: "Martial weapons", martialFL: "Martial weapons with Finesse or Light", martialL: "Martial weapons with Light", martialRanged: "Martial ranged weapons", simple: "Simple weapons" };
function subOverview(cls, key, curLvl) {
  const C = CLASSES[cls], s = C.subclasses[key]; if (!s) return "";
  const slug = subclassSlug(cls, key), cslug = classSlug(cls);
  const lvls = [...new Set(Object.keys(s.features).concat(Object.keys(s.spells || {})))].map(Number).sort((a, b) => a - b);
  const profs = [(s.armor || []).join(", "), (s.wprof || []).map(w => WPROF_TXT[w] || w).join(", "), (s.tools || []).join(", "), (s.skills || []).join(", ")].filter(Boolean).join(" · ");
  let h = `<div class="subov"><div class="row" style="margin-bottom:4px"><b style="font-size:16px">${esc(s.name)}</b>${s.legacy ? `<span class="chip">${esc(s.src)} · adapted</span>` : ""}</div>`;
  if (profs) h += `<p class="small" style="margin:2px 0"><b>Proficiencies:</b> ${esc(profs)}</p>`;
  h += lvls.map(l => {
    const fs = s.features[l] || [], sp = (s.spells || {})[l] || [];
    return `<div class="subovl ${curLvl && l <= curLvl ? "have" : ""}"><div class="subovh">Level ${l}${curLvl && l <= curLvl ? ' <span class="small muted">✓ you have this</span>' : ""}</div>
      ${fs.map(n => `<details><summary><b>${esc(n)}</b>${s.notes?.[n] ? "" : ""}</summary><div class="desc">${para(lookup(n, [slug, cslug].filter(Boolean), subDesc(cls, key, n))) || '<span class="muted small">No description imported.</span>'}</div></details>`).join("")}
      ${sp.length ? `<div class="small" style="margin:4px 0 2px"><b>Always prepared spells:</b> ${sp.map(n => esc(n)).join(", ")}</div>` : ""}</div>`;
  }).join("");
  (s.choices || []).forEach(ch => { h += `<div class="subovl"><div class="subovh">${esc(ch.label)} <span class="small muted">${ch.reset === "LR" ? "(change after each Long Rest)" : ch.reset === "SR" ? "(pick on each rest)" : "(choose once)"}</span></div>
    ${ch.options.map(o => `<details><summary><b>${esc(o)}</b></summary><div class="desc">${para(choiceText(ch, o))}</div></details>`).join("")}</div>`; });
  if ((s.resources || []).length) h += `<p class="small muted" style="margin:6px 0 0">Tracked uses on the play sheet: ${s.resources.map(r => esc(r.name)).join(", ")}</p>`;
  return h + `</div>`;
}
function poolPicker(pk, D, c, oldMax) {
  const p = D.pools[pk]; if (!p) return "";
  const cur = (c.pools[pk] || []);
  let opts = poolOptions(pk, D);
  if (POOLS[pk]?.filter) opts = opts.filter(o => POOLS[pk].filter(o, D) || cur.includes(o));
  if (POOLS[pk]?.sort) opts = opts.slice().sort(POOLS[pk].sort);
  const isSkill = pk.startsWith("skills:") || ["skillful", "keenSenses", "skillsLore", "primalKnowledge", "spSkills"].includes(pk) || POOLS[pk]?.skill;
  const taken = isSkill ? new Set(D.profSkills.filter(s => !cur.includes(s))) : LANG_POOLS.has(pk) ? new Set((D.languages || []).filter(l => !cur.includes(l))) : new Set();
  const info = POOLS_WITH_INFO.has(pk);
  const openSet = S.ui.optOpen ||= {};
  const head = `<b>${esc(poolLabel(pk))}</b> <span class="chip ${cur.length < p.max ? "acc" : ""}">${Math.min(cur.length, p.max)} / ${p.max}${oldMax !== undefined && p.max > oldMax ? ` (+${p.max - oldMax} new)` : ""}</span>${info ? ' <span class="small muted">tap ▸ to read</span>' : ""}`;
  const dis = (o, lock) => !cur.includes(o) && (cur.length >= p.max || taken.has(o) || lock);
  // simple grid (skills, languages, masteries)
  const box = o => `<label class="${taken.has(o) ? "muted" : ""}"><input type="checkbox" data-act="pool" data-k="${esc(pk)}" data-v="${esc(o)}" ${cur.includes(o) ? "checked" : ""} ${dis(o) ? "disabled" : ""}>${esc(o)}${taken.has(o) ? " ✓" : ""}</label>`;
  if (!info || pk === "mastery") return `<div style="margin:10px 0">${head}<div class="checks">${opts.map(box).join("")}</div></div>`;
  // single-column list with inline details
  const row = (o, lock, hint) => { const k = pk + "|" + o, open = openSet[k];
    return `<div class="optrow ${cur.includes(o) ? "on" : ""} ${lock && !cur.includes(o) ? "locked" : ""}">
      <div class="row" style="gap:6px;flex-wrap:nowrap"><label style="flex:1"><input type="checkbox" data-act="pool" data-k="${esc(pk)}" data-v="${esc(o)}" ${cur.includes(o) ? "checked" : ""} ${dis(o, lock) ? "disabled" : ""}> <b>${esc(o)}</b>${hint ? ` <span class="small muted">${esc(hint)}</span>` : ""}</label>
      <a href="#" class="opttog" data-act="optToggle" data-k="${esc(k)}">${open ? "▾ hide" : "▸ details"}</a></div>
      ${open ? `<div class="desc optdesc">${para(optionText(pk, o)) || '<span class="muted">No description found in the imported rules text.</span>'}${POOLS[pk]?.extra ? POOLS[pk].extra(o) : ""}</div>` : ""}
      ${cur.includes(o) ? optChoiceUI(pk, o, c, D) : ""}</div>`; };
  const pre = POOLS[pk]?.prereq;
  let body;
  if (POOLS[pk]?.group) { let last = ""; body = opts.map(o => { const g = POOLS[pk].group(o); const head = g !== last ? `<div class="pgrp">${esc(g)}</div>` : ""; last = g; return head + row(o, false, POOLS[pk].hint ? POOLS[pk].hint(o) : ""); }).join(""); }
  else if (!pre) body = opts.map(o => row(o)).join("");
  else {
    const lvl = D.cls[POOLS[pk].prereqCls || "warlock"] || 0, word = POOLS[pk].prereqWord || "Warlock", groups = {};
    opts.forEach(o => { const l = (pre[o] || [1])[0]; (groups[l] ||= []).push(o); });
    body = Object.keys(groups).sort((a, b) => a - b).map(l => `<div class="pgrp">${+l === 1 ? "No level prerequisite" : word + " level " + l + "+"}${lvl < +l ? ` <span class="muted" style="text-transform:none;font-weight:600">— unlocks at level ${l}</span>` : ""}</div>`
      + groups[l].map(o => row(o, lvl < +l, (pre[o] || [])[1] ? "needs " + pre[o][1] : "")).join("")).join("");
  }
  return `<div style="margin:10px 0">${head}<div class="optlist">${body}</div>${POOLS[pk]?.footer ? POOLS[pk].footer() : ""}</div>`;
}

function bBackground(c, D) {
  const b = c.background; const bg = bgData(c);
  const flt = S.ui.bgFilter || "";
  const list = Object.entries(BACKGROUNDS).filter(([k, x]) => !flt || x.abil.includes(flt));
  let h = `<div class="card"><h3>Choose a background</h3>
    <div class="row small" style="margin-bottom:8px"><span class="muted">Raises:</span>${["", ...ABILITIES].map(a => `<span class="chip ${flt === a ? "acc" : ""}" style="cursor:pointer" data-act="bgFilter" data-a="${a}">${a ? ABILITY_NAMES[a] : "Any"}</span>`).join("")}</div>
    <div class="grid gauto">${list.map(([k, x]) => `
    <div class="pick ${b.id === k ? "on" : ""}" data-act="setBg" data-id="${k}"><b>${x.name}</b>
    <span class="small muted">${x.abil.map(a => a === flt ? `<span style="color:var(--accent);font-weight:800">${ABBR[a]}</span>` : ABBR[a]).join(", ")} · ${x.feat}</span><div class="small">${x.skills.join(", ")} · ${x.tool}</div></div>`).join("")}
    <div class="pick ${b.id === "custom" ? "on" : ""}" data-act="setBg" data-id="custom"><b>✎ Custom background</b><span class="small muted">Any abilities · any origin feat</span><div class="small">2 skills · 1 tool of your choice</div></div></div></div>`;
  if (!bg) return h;
  const ab = bg.abil.map(a => [a, ABILITY_NAMES[a]]);
  const origins = Object.entries(FEATS).filter(([n, f]) => f.cat === "origin").map(([n]) => n);
  const featName = bg.feat.replace(/\s*\(.*\)$/, "");
  const presetList = !bg.custom && !bg.featChanged && /\(/.test(bg.feat);
  const p111 = b.p111 || [];
  h += `<div class="card"><h3>${esc(bg.name)}</h3>
   ${bg.custom ? `<p><label>Name ${inp("background.customName", b.customName || "", { ph: "e.g. Shipwright", style: "width:240px" })}</label></p>` : ""}
   <p><b>Ability scores</b> ${bg.custom ? "(any)" : `(choose among ${bg.abil.map(a => ABILITY_NAMES[a]).join(", ")})`}:</p>
   <div class="row"><label><input type="radio" name="bgm" data-act="bgMode" value="21" ${b.mode !== "111" ? "checked" : ""}> +2 to one, +1 to another</label>
   <label><input type="radio" name="bgm" data-act="bgMode" value="111" ${b.mode === "111" ? "checked" : ""}> +1 to three</label></div>
   ${b.mode !== "111" ? `<div class="row" style="margin-top:6px"><label>+2 ${sel("background.plus2", b.plus2, ab, { blank: "—" })}</label><label>+1 ${sel("background.plus1", b.plus1, ab.filter(x => x[0] !== b.plus2), { blank: "—" })}</label></div>`
      : bg.custom ? `<div class="row" style="margin-top:6px">${[0, 1, 2].map(i => `<label>+1 ${sel("background.p111." + i, p111[i], ab.filter(x => !p111.some((v, j) => j !== i && v === x[0])), { blank: "—" })}</label>`).join("")}</div>`
      : `<p class="small">+1 to ${bg.abil.map(a => ABILITY_NAMES[a]).join(", ")}</p>`}
   <p><b>Skills:</b> ${bg.custom ? `<span class="chip ${bg.skills.length < 2 ? "acc" : ""}">${bg.skills.length}/2</span>` : bg.skills.join(", ")}</p>
   ${bg.custom ? `<div class="checks">${ALL_SKILLS.map(s => `<label><input type="checkbox" data-act="bgSkill" data-v="${s}" ${bg.skills.includes(s) ? "checked" : ""} ${!bg.skills.includes(s) && bg.skills.length >= 2 ? "disabled" : ""}>${s}</label>`).join("")}</div>` : ""}
   <p><b>Tool proficiency:</b> ${bg.custom ? sel("background.tool", b.tool, TOOLS, { blank: "— choose a tool —" }) : BACKGROUNDS[b.id].tool.startsWith("One") ? inp("background.tool", b.tool, { ph: BACKGROUNDS[b.id].tool }) : bg.tool}</p>
   ${!bg.custom && START_EQUIP.background[b.id] ? `<p style="margin-bottom:4px"><b>Equipment</b> <span class="small muted">— pick one; it's added to your equipment</span></p>${equipOptions(c, D, "bg")}` : ""}
   <p><b>Origin feat:</b> ${bg.custom ? "" : `${esc(bg.origFeat)} <label class="small" style="margin-left:10px"><input type="checkbox" data-act="bgFeatSwap" ${bg.featChanged ? "checked" : ""}> choose a different origin feat</label>`}</p>
   ${bg.custom || bg.featChanged ? featSelect("__bg", { name: b.featOverride }, ["origin"]) : ""}
   ${featName ? featPicks("bgFeat", { name: featName, ...c.bgFeat, presetList }, D) : ""}
   ${featName ? `<details style="margin-top:8px"><summary>Feat description</summary><div class="desc">${para(featDesc(featName)) || '<span class="muted">Not imported.</span>'}</div></details>` : ""}
   ${bg.custom ? "" : `<details><summary>Background description</summary><div class="desc">${para(pageText(findPage("background", bg.name))) || '<span class="muted">Not imported.</span>'}</div></details>`}
  </div>`;
  return h;
}

function bAbilities(c, D) {
  const pb = c.abilMethod === "pointbuy";
  const spent = ABILITIES.reduce((s, a) => s + (POINT_BUY_COST[c.base[a]] ?? 99), 0);
  return `<div class="card"><h3>Ability scores</h3>
  <div class="row"><label><input type="radio" name="am" data-act="abilMethod" value="pointbuy" ${pb ? "checked" : ""}> Point buy (27)</label>
  <label><input type="radio" name="am" data-act="abilMethod" value="manual" ${!pb ? "checked" : ""}> Manual / rolled / standard array</label>
  ${pb ? `<span class="chip ${spent > 27 ? "acc" : ""}" style="font-size:14px">Points: ${27 - spent} left</span>` : `<button class="ghost small" data-act="stdArray">Fill standard array 15,14,13,12,10,8</button>`}</div>
  ${pb ? `<label class="small" style="display:block;margin-top:6px"><input type="checkbox" data-act="pbLow" ${c.pbLow ? "checked" : ""}> Allow scores below 8 (house rule): 8 → 6 gives +1 point, 6 → 4 another +1 · lowest is 4</label>` : ""}
  <table class="t" style="margin-top:10px;max-width:640px"><tr><th>Ability</th><th class="num">Base</th><th class="num">Bonus</th><th class="num">Total</th><th class="num">Mod</th></tr>
  ${ABILITIES.map(a => `<tr style="background:var(--${a})"><td><b>${ABILITY_NAMES[a]}</b>${D.startCls && CLASSES[D.startCls].primary.includes(a) ? ' <span class="chip">primary</span>' : ""}</td>
    <td class="num">${pb ? `<button class="small ghost" data-act="pbm" data-a="${a}" data-d="-1" ${c.base[a] <= (c.pbLow ? 4 : 8) ? "disabled" : ""}>−</button> <b style="display:inline-block;width:24px">${c.base[a]}</b> <button class="small ghost" data-act="pbm" data-a="${a}" data-d="1" ${c.base[a] >= 15 || (POINT_BUY_COST[pbStep(c.base[a], 1)] - POINT_BUY_COST[c.base[a]]) > 27 - spent ? "disabled" : ""}>+</button>` : inp("base." + a, c.base[a], { type: "number" })}</td>
    <td class="num">${D.bonus[a] ? sgn(D.bonus[a]) : ""}</td><td class="num big">${D.score[a]}</td><td class="num big">${sgn(D.mod[a])}</td></tr>`).join("")}</table>
  <p class="small muted">Bonuses come from your background and from Ability Score Improvements / feats chosen when levelling.</p></div>
  <div class="card"><h3>Ability used for skills</h3><p class="small muted">Change which ability a skill uses by default — e.g. Strength for Intimidation if your DM allows it. Rolls and the sheet then use that ability.</p>
    <div class="skabil">${ALL_SKILLS.map(s => `<label class="${(c.skillAbil || {})[s] ? "on" : ""}"><span>${s}</span>${sel(`skillAbil.${s}`, (c.skillAbil || {})[s] || "", ABILITIES.filter(a => a !== SKILLS[s]).map(a => [a, ABILITY_NAMES[a]]), { blank: ABILITY_NAMES[SKILLS[s]] + " (normal)" })}</label>`).join("")}</div></div>`;
}

function bLevels(c, D) {
  let h = `<div class="card"><div class="row"><h3 style="margin:0">Levels</h3><span class="chip acc">Character level ${D.level}</span>
    <button class="right" data-act="levelup">⬆ ${D.level ? "Level up" : "Choose first class"}</button>${D.level ? `<button class="ghost" data-act="poplevel">Remove last level</button>` : ""}</div></div>`;
  if (D.cls.sorcerer) h += `<div class="card"><h3>Sorcerer spellcasting</h3>
    <label class="eqopt ${!c.spellPoints ? "on" : ""}"><input type="radio" name="spmode" data-act="spMode" value="slots" ${!c.spellPoints ? "checked" : ""}> <b>Spell slots</b> <span class="small muted">— the standard rules; Sorcery Points stay separate (Font of Magic converts between them)</span></label>
    <label class="eqopt ${c.spellPoints ? "on" : ""}"><input type="radio" name="spmode" data-act="spMode" value="points" ${c.spellPoints ? "checked" : ""}> <b>Spell points (Mana)</b> <span class="small muted">— variant rule (DMG): you spend mana to cast; your Sorcery Points join the same pool, 1 : 1</span></label>
    ${c.spellPoints && D.spellPoints ? `<p class="small" style="margin:6px 0 0">Pool now: <b>${D.spellPoints.max}</b> mana (${D.spellPoints.base} mana + ${D.spellPoints.sorc} Sorcery Points). Cost per spell level: ${SPELL_POINT_COST.slice(1, D.spellPoints.maxLvl + 1).map((x, i) => `L${i + 1}&nbsp;${x}`).join(" · ")}. Level 6+ once each per long rest.</p>` : ""}</div>`;
  const LG = levelGrants(c), open = S.ui.lvOpen ||= {};
  c.levels.forEach((lv, i) => {
    const C = CLASSES[lv.cls], cl = classLevelAt(c, i);
    const feats = (C.features[cl] || []);
    const sub = D.subs[lv.cls];
    const names = feats.map(n => n === "@sub" ? (sub ? sub.name + ": " + ((sub.features[cl] || []).join(", ") || "—") : "Subclass") : n === "@asi" ? "Ability Score Improvement" : n === "@boon" ? "Epic Boon" : n);
    const g = LG[i] || [], isOpen = !!open[i];
    const picksTxt = g.map(x => (c.pools[x.k] || []).slice(x.from, x.to).filter(Boolean)).flat();
    const asiTxt = lv.asi ? (lv.asi.mode === "feat" ? lv.asi.feat?.name : [lv.asi.a1, lv.asi.a2].filter(Boolean).map(a => ABBR[a] || a).join(" + ")) : "";
    h += `<div class="lvl ${isOpen ? "lvopen" : ""}"><div class="row"><b class="lvtap" data-act="lvlOpen" data-i="${i}">${isOpen ? "▾" : "▸"} Level ${i + 1}</b><span class="lvtap" data-act="lvlOpen" data-i="${i}">— ${C.name} ${cl}</span><span class="muted small lvtap" data-act="lvlOpen" data-i="${i}">${names.join(" · ")}</span>
      ${!isOpen && (picksTxt.length || asiTxt) ? `<div class="lvchips lvtap" data-act="lvlOpen" data-i="${i}">${[asiTxt, ...picksTxt].filter(Boolean).map(t => `<span class="chip">${esc(t)}</span>`).join("")}${g.some(x => (c.pools[x.k] || []).slice(x.from, x.to).filter(Boolean).length < x.to - x.from) ? '<span class="chip warn">choice missing</span>' : ""}</div>` : ""}
      <span class="right small">HP: ${i === 0 ? `${C.hd} (max)` : `${inp(`levels.${i}.hp`, lv.hp ?? (C.hd / 2 + 1), { type: "number", attr: `min="1" max="${C.hd}"` })} / d${C.hd}`}</span></div>
      ${feats.includes("@sub") && cl === Object.keys(C.features).find(k => C.features[k].includes("@sub")) * 1 ? `<div class="row" style="margin-top:6px"><label>Subclass: ${sel("subclasses." + lv.cls, c.subclasses[lv.cls], Object.entries(C.subclasses).map(([k, s]) => [k, s.name + (s.legacy ? " (2014)" : "") + (lv.cls === "fighter" && k === "battlemaster" && c.optManeuvers ? " — not available (optional rule)" : "")]), { blank: "— choose —" }).replace(lv.cls === "fighter" && c.optManeuvers ? '<option value="battlemaster"' : "\u0000", '<option disabled value="battlemaster"')}</label></div>${lv.cls === "fighter" ? `<label class="small" style="display:block;margin-top:6px"><input type="checkbox" data-act="optManeuvers" ${c.optManeuvers ? "checked" : ""}> Optional rule: every Fighter gets the Battle Master's <b>maneuvers and superiority dice</b> — <b>d6</b> dice, 2 at level 3 / 3 at 7 / 4 at 15, back on a Short Rest (Battle Master can't be chosen then)</label>` : ""}
      ${c.subclasses[lv.cls] ? `<details class="subdet"><summary class="small"><b>📖 Everything ${esc(C.subclasses[c.subclasses[lv.cls]]?.name || "")} gives</b> (now and at later levels)</summary>${subOverview(lv.cls, c.subclasses[lv.cls], D.cls[lv.cls])}</details>` : ""}` : ""}
      ${isOpen ? levelDetail(c, D, i, lv.cls, cl, g) : ""}
      ${isOpen && (feats.includes("@asi") || feats.includes("@boon")) ? asiEditor(`levels.${i}.asi`, lv.asi, D, feats.includes("@boon")) : ""}
    </div>`;
  });
  const pk = Object.keys(D.pools);
  if (pk.length) h += `<div class="card"><h3>Class & species options</h3><p class="small muted">Skill choices, expertise, weapon masteries, fighting styles, invocations… You can change these any time (e.g. swapping a mastery after a long rest).</p>${pk.map(k => poolPicker(k, D, c)).join("")}</div>`;
  return h;
}
// which pool picks belong to which level: compare the pool sizes of the character cut off after each level
function levelGrants(c) {
  const out = [], base = derive({ ...c, levels: [] }).pools; let prev = {};
  for (let i = 0; i < c.levels.length; i++) {
    const P = derive({ ...c, levels: c.levels.slice(0, i + 1) }).pools, g = [];
    for (const k in P) { const was = prev[k] ?? (base[k]?.max || 0); if (P[k].max > was) g.push({ k, from: was, to: P[k].max }); }
    out.push(g); prev = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.max]));
  }
  return out;
}
// what a level gives: its features (tap to read) and the choices made there (change them in place)
function levelDetail(c, D, i, cls, cl, g) {
  const C = CLASSES[cls], feats = C.features[cl] || [], sub = D.subs[cls], list = [];
  feats.forEach(n => { if (n === "@sub") { if (sub) (sub.features[cl] || []).forEach(x => list.push([x, sub.name, true])); } else if (n !== "@asi" && n !== "@boon") list.push([n, C.name, false]); });
  const slug = classSlug(cls), ss = c.subclasses[cls] ? subclassSlug(cls, c.subclasses[cls]) : null;
  let h = list.length ? `<div class="lvfeats">${list.map(([n, src, isSub]) => `<details><summary><b>${esc(n)}</b> <span class="muted small">${esc(src)}</span>${C.notes?.[n] ? ` <span class="chip">${esc(C.notes[n](cl, D))}</span>` : ""}</summary><div class="desc">${para(lookup(n, [ss, slug].filter(Boolean), isSub ? subDesc(cls, c.subclasses[cls], n) : "")) || '<span class="muted">No description imported.</span>'}</div></details>`).join("")}</div>` : "";
  for (const { k, from, to } of g) {
    const cur = c.pools[k] || [], opts = poolOptions(k, D), pre = POOLS[k]?.prereq, lvlNow = pre ? (D.cls[POOLS[k].prereqCls || "warlock"] || 0) : 99;
    h += `<div class="lvchoice"><b class="small">${esc(poolLabel(k))}</b>${to - from > 1 ? ` <span class="small muted">(${to - from} picks at this level)</span>` : ""}`;
    for (let j = from; j < to; j++) {
      const v = cur[j] || "", others = new Set(cur.filter((x, n) => n !== j));
      const ok = opts.filter(o => o === v || ((POOLS[k]?.repeat || !others.has(o)) && (!pre || (pre[o] || [1])[0] <= lvlNow)));
      h += `<div class="row lvpick"><select data-act="poolSet" data-k="${esc(k)}" data-j="${j}"><option value="">— choose —</option>${ok.map(o => `<option ${o === v ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
        ${v && POOLS_WITH_INFO.has(k) ? `<a href="#" class="small" data-act="optToggle" data-k="${esc(k + "|" + v)}">${S.ui.optOpen?.[k + "|" + v] ? "▾ hide" : "▸ details"}</a>` : ""}</div>
        ${v && S.ui.optOpen?.[k + "|" + v] ? `<div class="desc optdesc">${para(optionText(k, v)) || '<span class="muted">No description found in the imported rules text.</span>'}</div>` : ""}`;
    }
    h += `</div>`;
  }
  return h || '<p class="small muted">Nothing to choose at this level.</p>';
}
function asiEditor(path, a, D, boon) {
  a = a || {};
  const ab = ABILITIES.map(x => [x, ABILITY_NAMES[x]]);
  let h = `<div style="margin-top:6px"><div class="row"><b>${boon ? "Epic Boon" : "Ability Score Improvement"}:</b>
    <label><input type="radio" data-act="asiMode" data-p="${path}" value="asi" ${a.mode === "asi" ? "checked" : ""} name="${path}"> Ability scores</label>
    <label><input type="radio" data-act="asiMode" data-p="${path}" value="feat" ${a.mode === "feat" ? "checked" : ""} name="${path}"> Feat</label></div>`;
  if (a.mode === "asi") {
    h += `<div class="row" style="margin-top:4px">${sel(path + ".t", a.t || "2", [["2", "+2 to one"], ["11", "+1 to two"]])} ${sel(path + ".a1", a.a1, ab, { blank: "—" })} ${a.t === "11" ? sel(path + ".a2", a.a2, ab.filter(x => x[0] !== a.a1), { blank: "—" }) : ""}</div>`;
  } else if (a.mode === "feat") {
    const cats = boon ? ["boon", "general", "origin", "other"] : ["general", "origin", "other"];
    if (D.pools.fightingStyle) cats.push("style");
    h += `<div style="margin-top:4px">${featSelect(path + ".feat", a.feat, cats)}${featPicks(path + ".feat", a.feat, D)}</div>`;
  }
  return h + `</div>`;
}

// ---------- spells tab ----------
function bSpells(c, D) {
  const tabs = D.casters.map(x => [x.cls, x.name]).concat([["other", "Other (feats, items)"]]);
  if (!S.ui.spTab || !tabs.find(t => t[0] === S.ui.spTab)) S.ui.spTab = tabs[0][0];
  const cur = S.ui.spTab;
  let h = `<div class="card"><div class="subtabs">${tabs.map(([k, l]) => `<button class="${cur === k ? "on" : ""}" data-act="spTab" data-k="${k}">${l}</button>`).join("")}</div>`;
  const cs = D.casters.find(x => x.cls === cur);
  const mine = c.spells.filter(s => s.cls === cur);
  if (cs && BOOK_CLASSES.includes(cs.cls)) h += bookTabs(c, D, cs);
  else if (cs) {
    const nC = mine.filter(s => (spellInfo(s.name)?.level ?? s.level) === 0).length, nP = mine.length - nC;
    h += `<div class="row"><span class="chip ${nC > cs.cantrips ? "acc" : ""}">Cantrips ${nC} / ${cs.cantrips}</span><span class="chip ${nP > cs.prepared ? "acc" : ""}">Prepared spells ${nP} / ${cs.prepared}</span>
      <span class="chip">Max spell level ${cs.maxLvl}</span><span class="chip">Save DC ${cs.dc} · Attack ${sgn(cs.atk)} (${ABILITY_NAMES[cs.ability]})</span></div>`;
  } else h += `<p class="small muted">Spells from feats (Magic Initiate, Fey Touched…), items or other sources. Pick from any list.</p>`;
  const always = D.alwaysSpells.filter(s => s.cls === cur || (cur === "other" && (s.cls === "species" || s.cls === "feat")));
  if (always.length) h += `<p><b>Always prepared:</b> ${always.map(s => `<span class="chip">${esc(s.name)}</span>`).join("")}</p>`;
  if (cs && BOOK_CLASSES.includes(cs.cls) && wizBookMode(cs)) h += `<p><b>In your spellbook:</b> ${(c.spellbook || []).slice().sort((a, b) => bookLevel(a) - bookLevel(b) || a.name.localeCompare(b.name)).map(s => `<span class="chip acc">${esc(s.name)} <a href="#" data-act="bookDel" data-n="${esc(s.name)}">✕</a></span>`).join("") || '<span class="muted">empty</span>'}</p>`;
  else h += `<p><b>${cs && BOOK_CLASSES.includes(cs.cls) ? "Prepared" : "Chosen"}:</b> ${mine.map(s => `<span class="chip acc">${esc(s.name)} <a href="#" data-act="spellDel" data-n="${esc(s.name)}" data-c="${cur}">✕</a></span>`).join("") || '<span class="muted">none</span>'}</p>`;
  const schools = [...new Set(S.idx.spellList.map(s => s.school).filter(Boolean))].sort(), fsch = S.ui.spSchools || [];
  const lists = [...new Set(S.idx.spellList.flatMap(s => s.classes))].filter(x => CLASSES[x] || /^[a-z]+$/.test(x)).sort();
  const classFilter = cur === "other" || S.ui.spAll;
  h += `<div class="row"><input id="spq" placeholder="Search spells…" value="${esc(S.ui.spq || "")}" data-act-input="spq" style="flex:1">
    ${cur === "other" ? "" : `<label class="small"><input type="checkbox" data-act="spAll" ${S.ui.spAll ? "checked" : ""}> show all lists</label>`}
    ${classFilter && lists.length ? `<label class="small">Class list ${sel("__spcls", S.ui.spClass || "", lists.map(x => [x, CLASSES[x]?.name || cap(x)]), { blank: "all classes", attr: 'data-act="spClass"' }).replace('data-path="__spcls"', "")}</label>` : ""}</div>
    ${schools.length ? `<div class="row small" style="margin-top:6px;gap:4px"><span class="muted">School:</span><span class="chip ${fsch.length ? "" : "acc"}" style="cursor:pointer" data-act="spSchool" data-v="">All</span>${schools.map(x => `<span class="chip ${fsch.includes(x) ? "acc" : ""}" style="cursor:pointer" data-act="spSchool" data-v="${esc(x)}">${esc(x)}</span>`).join("")}</div>` : ""}
    ${cs && !S.idx.spellList.some(s => s.classes.includes(cs.list)) && S.idx.spellList.length ? `<p class="small warn">The imported rules text has no ${esc(cs.name)} spell list, so all spells up to level ${cs.maxLvl} are shown — pick the ones on your class list.</p>` : ""}
    <div id="splist">${spellList(c, D, cur, cs)}</div>
    <div class="row" style="margin-top:10px"><button class="small" data-act="spNew">＋ New own spell</button><span class="small muted">Or open a spell and tap ⧉ to copy and change it.</span></div>
    <div class="row" style="margin-top:10px"><span class="small muted">Not in the list?</span><input id="spman" placeholder="Spell name"><select id="spmanl">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => `<option value="${l}">${l ? "Level " + l : "Cantrip"}</option>`).join("")}</select><button class="small" data-act="spellAddMan" data-c="${cur}">Add</button></div></div>`;
  return h;
}
function spellList(c, D, cur, cs) {
  const q = norm(S.ui.spq || "");
  let list = S.idx.spellList;
  if (!list.length) return `<p class="muted">No spell data imported — import the wiki on the home screen, or add spells by name below.</p>`;
  const hasList = cs && S.idx.spellList.some(s => s.classes.includes(cs.list));
  if (cs && !S.ui.spAll) list = list.filter(s => (!hasList || s.classes.includes(cs.list)) && s.level <= cs.maxLvl);
  if (q) list = list.filter(s => norm(s.name).includes(q));
  if ((cur === "other" || S.ui.spAll) && S.ui.spClass) list = list.filter(s => s.classes.includes(S.ui.spClass));
  if ((S.ui.spSchools || []).length) list = list.filter(s => S.ui.spSchools.includes(s.school));
  if (S.modal?.type === "longRest") list = list.filter(s => s.level > 0);   // cantrips change only on level-up
  const before = list; list = bookFilter(c, cs, list);   // wizard: prepare only from the spellbook
  const hiddenByBook = before.filter(s => s.level > 0 && !list.includes(s) && (S.ui.spLegacy !== false || !s.legacy));
  const bookHint = hiddenByBook.length ? `<div class="small warn" style="margin:6px 0">📕 Only spells <b>in your spellbook</b> can be prepared here. ${q ? `${hiddenByBook.length} matching Wizard spell${hiddenByBook.length === 1 ? "" : "s"} (${esc(hiddenByBook.slice(0, 3).map(s => s.name).join(", "))}${hiddenByBook.length > 3 ? " …" : ""}) ${hiddenByBook.length === 1 ? "is" : "are"} not in it yet.` : ""} <a href="#" data-act="wizMode" data-k="book">Add spells to your spellbook →</a></div>` : "";
  const nLegacy = list.filter(s => s.legacy).length;
  if (S.ui.spLegacy === false) list = list.filter(s => !s.legacy);
  // casting time, damage type and range filters (options come from the spells still in the list)
  const dts = [...new Set(list.flatMap(s => spellDmgTypes(s)))].sort((a, b) => a === "healing" ? 1 : b === "healing" ? -1 : a.localeCompare(b));
  const rgs = [...new Set(list.map(s => rangeKey(s.range)).filter(Boolean))].sort((a, b) => rangeOrder(a) - rangeOrder(b) || a.localeCompare(b));
  const FT = S.ui.bspf || "", FD = dts.includes(S.ui.bspd) ? S.ui.bspd : "", FR = rgs.includes(S.ui.bspr) ? S.ui.bspr : "";
  const TIMES = [["", "Any casting time"], ["A", "Action"], ["BA", "Bonus action"], ["R", "Reaction"], ["rit", "Ritual"], ["conc", "Concentration"]];
  const filt = `<div class="spfilter2"><select data-act="bspTime" class="${FT ? "on" : ""}">${TIMES.map(([k, l]) => `<option value="${k}" ${FT === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    <select data-act="bspDmg" class="${FD ? "on" : ""}"><option value="">Any damage type</option>${dts.map(t => `<option value="${t}" ${FD === t ? "selected" : ""}>${t === "healing" ? "♥ Healing" : cap(t)}</option>`).join("")}</select>
    <select data-act="bspRange" class="${FR ? "on" : ""}"><option value="">Any range</option>${rgs.map(r => `<option ${FR === r ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>
    ${FT || FD || FR ? `<button class="small ghost" data-act="bspClear">✕ Clear</button>` : ""}</div>
    <label class="small" style="display:block;margin:4px 0 6px"><input type="checkbox" data-act="spLegacy" ${S.ui.spLegacy === false ? "" : "checked"}> Show older spells that weren't reprinted in 2024 (Xanathar's, Tasha's …)${nLegacy || S.ui.spLegacy === false ? "" : ' <span class="muted">— none in your rules text yet: re-import the wiki on the laptop</span>'}</label>`;
  if (FT) list = list.filter(s => FT === "rit" ? s.ritual : FT === "conc" ? s.conc : actKind("", s.time) === FT);
  if (FD) list = list.filter(s => spellDmgTypes(s).includes(FD));
  if (FR) list = list.filter(s => rangeKey(s.range) === FR);
  const bookMode = wizBookMode(cs), chosen = new Set(bookMode ? (c.spellbook || []).map(s => s.name) : c.spells.filter(s => s.cls === cur).map(s => s.name));
  if (!list.length) return filt + bookHint + '<p class="muted small">No spells match these filters.</p>';
  const groups = {}; list.slice(0, 400).forEach(s => (groups[s.level] ||= []).push(s));
  return filt + bookHint + Object.entries(groups).map(([lv, ss]) => `<h4 style="margin:10px 0 4px">${+lv ? "Level " + lv : "Cantrips"}</h4>` + ss.map(s => `
    <div class="spell"><div class="h"><input type="checkbox" data-act="${bookMode ? "bookToggle" : "spellToggle"}" data-n="${esc(s.name)}" data-l="${s.level}" data-c="${cur}" ${chosen.has(s.name) ? "checked" : ""}>
    <b data-act="toggleOpen" style="flex:1">${esc(s.name)}</b>${s.custom ? '<span class="tag own">★ own</span>' : ""}${s.legacy && s.source ? `<span class="tag" title="${esc(s.source)} (2014 rules)">${esc(s.source.replace(/:.*$/, "").replace(/^(Xanathar|Tasha|Fizban)'?s.*$/, "$1's"))}</span>` : ""}<span class="tag">${esc(s.school)}</span>${s.conc ? '<span class="tag">C</span>' : ""}${s.ritual ? '<span class="tag">R</span>' : ""}<span class="muted small">${esc(s.time)}</span></div>
    <div class="body hidden"><div class="meta">${esc([s.time && "Casting time: " + s.time, s.range && "Range: " + s.range, s.comp && "Components: " + s.comp, s.dur && "Duration: " + s.dur].filter(Boolean).join(" · "))}</div><div class="desc">${para(s.text)}</div>
    <div class="row" style="margin-top:6px"><button class="small ghost" data-act="spCopy" data-n="${esc(s.name)}">⧉ Copy &amp; edit as my own spell</button>${s.custom ? `<button class="small ghost" data-act="spEdit" data-n="${esc(s.name)}">✎ Edit</button>` : ""}</div></div></div>`).join("")).join("");
}

// ---------- own spells (homebrew): made from scratch or copied from an existing spell ----------
const SPELL_SCHOOLS = ["Abjuration", "Conjuration", "Divination", "Enchantment", "Evocation", "Illusion", "Necromancy", "Transmutation"];
function syncHomebrew(c) {
  const own = S.customSpells || []; if (!own.length && !c.homebrewSpells) return;
  const names = new Set((c.spells || []).map(s => norm(s.name)).concat((c.freeCasts || []).map(norm)));
  const keep = {}; for (const s of own) if (names.has(norm(s.name))) keep[norm(s.name)] = { ...s };
  for (const [k, s] of Object.entries(c.homebrewSpells || {})) if (!keep[k] && names.has(k)) keep[k] = s;   // own spells from another device
  c.homebrewSpells = keep;
}
async function saveCustomSpells() { await DB.set("customSpells", S.customSpells || []); buildIndex(); }
async function mergeCustomSpells(c) {
  let ch = false; S.customSpells ||= [];
  for (const s of Object.values(c.homebrewSpells || {})) if (s?.name && !S.customSpells.some(x => norm(x.name) === norm(s.name))) { S.customSpells.push({ ...s, id: s.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 5) }); ch = true; }
  if (ch) await saveCustomSpells();
}
function spellEditOpen(src, copy) {
  const s = src ? { ...src } : { name: "", level: 1, school: "Evocation", time: "Action", range: "60 feet", comp: "V, S", dur: "Instantaneous", conc: false, ritual: false, classes: [], text: "" };
  if (copy) { delete s.id; s.name = src.name + " (homebrew)"; s.base = src.base || src.name; }
  openModal({ type: "spellEdit", d: { ...s, classes: [...(s.classes || [])] }, orig: copy ? "" : s.name, copyOf: copy ? src.name : "" });
}
function mSpellEdit() {
  const d = S.modal.d, lists = [...new Set(Object.keys(CLASSES).concat((S.idx.spellList || []).flatMap(s => s.classes || [])))].filter(x => CLASSES[x]);
  return `<h2>${S.modal.copyOf ? "Copy of " + esc(S.modal.copyOf) : d.id ? "Edit own spell" : "New spell"}</h2>
    <div class="spform">
      <label class="full">Name<input id="se_name" value="${esc(d.name)}"></label>
      <label>Level<select id="se_level">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => `<option value="${l}" ${+d.level === l ? "selected" : ""}>${l ? "Level " + l : "Cantrip"}</option>`).join("")}</select></label>
      <label>School<select id="se_school">${SPELL_SCHOOLS.map(x => `<option ${d.school === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      <label>Casting time<input id="se_time" value="${esc(d.time || "")}" list="se_times"></label>
      <label>Range<input id="se_range" value="${esc(d.range || "")}"></label>
      <label>Components<input id="se_comp" value="${esc(d.comp || "")}"></label>
      <label>Duration<input id="se_dur" value="${esc(d.dur || "")}"></label>
      <label class="chk"><input type="checkbox" id="se_conc" ${d.conc ? "checked" : ""}> Concentration</label>
      <label class="chk"><input type="checkbox" id="se_ritual" ${d.ritual ? "checked" : ""}> Ritual</label>
      <label>Works like <span class="small muted">(rules in the app)</span><input id="se_base" value="${esc(d.base || "")}" list="se_bases" placeholder="e.g. Divine Smite"></label>
      <label>Casts per Long Rest<select id="se_limit"><option value="">unlimited (normal)</option><option value="mod" ${d.limit === "mod" ? "selected" : ""}>= spellcasting modifier</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${String(d.limit) === String(n) ? "selected" : ""}>${n}</option>`).join("")}</select></label>
      <label>Damage type<select id="se_dtype"><option value="">from the description</option>${DMG_TYPES.map(t => `<option value="${t.toLowerCase()}" ${d.dtype === t.toLowerCase() ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    </div>
    <datalist id="se_bases">${[...new Set(SMITES.map(x => x[0]).concat(Object.keys(BUFFS)))].map(n => `<option>${esc(n)}</option>`).join("")}</datalist>
    <datalist id="se_times"><option>Action</option><option>Bonus Action</option><option>Reaction</option><option>1 minute</option><option>10 minutes</option><option>1 hour</option></datalist>
    <p class="small muted" style="margin:10px 0 4px">On the spell lists of:</p>
    <div class="row small" style="gap:4px 12px">${lists.map(x => `<label><input type="checkbox" class="se_cls" value="${x}" ${d.classes.includes(x) ? "checked" : ""}> ${esc(CLASSES[x].name)}</label>`).join("")}</div>
    <label style="display:block;margin-top:10px">Description <span class="small muted">(dice like 8d6 become rollable)</span><textarea id="se_text" style="min-height:160px">${esc(d.text || "")}</textarea></label>
    <div class="foot">${d.id ? `<button class="ghost" data-act="seDel">🗑 Delete</button>` : ""}<button class="ghost" data-act="modalClose">Cancel</button><button data-act="seSave">Save spell</button></div>`;
}
function readSpellForm() {
  const d = S.modal.d, v = id => document.getElementById(id);
  Object.assign(d, { name: v("se_name").value.trim(), level: +v("se_level").value, school: v("se_school").value, time: v("se_time").value.trim(), range: v("se_range").value.trim(),
    comp: v("se_comp").value.trim(), dur: v("se_dur").value.trim(), conc: v("se_conc").checked, ritual: v("se_ritual").checked, classes: [...document.querySelectorAll(".se_cls:checked")].map(x => x.value), text: v("se_text").value,
    base: (v("se_base")?.value || "").trim(), dtype: v("se_dtype")?.value || "", limit: v("se_limit")?.value || "" });
  return d;
}
const SPELL_ACT = {   // merged into ACT in sheet.js
  spNew: () => spellEditOpen(null),
  spCopy: (el, e) => { e.stopPropagation(); const s = spellInfo(el.dataset.n); if (s) spellEditOpen(s, true); },
  spEdit: (el, e) => { e.stopPropagation(); const s = (S.customSpells || []).find(x => norm(x.name) === norm(el.dataset.n)); if (s) spellEditOpen(s); },
  seSave: async () => {
    const d = readSpellForm(); if (!d.name) return toast("Give the spell a name");
    S.customSpells ||= [];
    const clash = S.customSpells.find(x => norm(x.name) === norm(d.name) && x.id !== d.id);
    const wiki = Object.values(S.wiki.spells || {}).some(x => norm(x.name || "") === norm(d.name));
    if (clash || (wiki && norm(S.modal.orig) !== norm(d.name))) return toast("A spell with that name already exists — pick another name");
    if (d.id) { const i = S.customSpells.findIndex(x => x.id === d.id); S.customSpells[i] = { ...d };
      if (S.modal.orig && norm(S.modal.orig) !== norm(d.name) && S.char) S.char.spells.forEach(s => { if (norm(s.name) === norm(S.modal.orig)) s.name = d.name; }); }
    else S.customSpells.push({ ...d, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5) });
    await saveCustomSpells(); closeModal(); if (S.char) save(); render(); toast("Spell saved");
  },
  seDel: async () => { const d = S.modal.d; if (!confirm(`Delete your spell "${d.name}"? Characters who chose it keep a copy.`)) return;
    S.customSpells = (S.customSpells || []).filter(x => x.id !== d.id); await saveCustomSpells(); closeModal(); render(); }
};

// ---------- extra features from other classes (house rules, boons, multiclass dips …) ----------
// a few options that live inside another feature's text but are often taken on their own
const CLASS_OPTIONS = { paladin: ["Divine Sense"], cleric: ["Divine Spark", "Turn Undead"], monk: ["Flurry of Blows", "Patient Defense", "Step of the Wind"], druid: ["Wild Companion"], warlock: ["Pact of the Blade", "Pact of the Chain", "Pact of the Tome"] };
// short summaries for those options (the wiki has them inside another feature, not as their own heading)
const CLASS_OPT_DESC = {
  "Divine Sense": "Bonus Action, expend a Channel Divinity: for 10 minutes (or until Incapacitated) you sense the location of any Celestial, Fiend or Undead within 60 ft that isn't behind total cover, and know its creature type. You also sense consecrated or desecrated places and objects in that range.",
  "Divine Spark": "Magic action, expend a Channel Divinity: point your Holy Symbol at a creature within 30 ft and roll 1d8 + Wis (2d8 at Cleric 7, 3d8 at 13, 4d8 at 18). Either it regains that many HP, or it makes a Con save and takes that much Necrotic or Radiant damage (half on a success).",
  "Turn Undead": "Magic action, expend a Channel Divinity: each Undead of your choice within 30 ft makes a Wis save. On a failure it is Frightened and Incapacitated for 1 minute, and tries to move away from you; it ends early if it takes damage or you're Incapacitated or die.",
  "Flurry of Blows": "Spend 1 Focus Point to make two Unarmed Strikes as a Bonus Action.",
  "Patient Defense": "Take the Disengage action as a Bonus Action; or spend 1 Focus Point to take both Disengage and Dodge as a Bonus Action.",
  "Step of the Wind": "Take the Dash action as a Bonus Action; or spend 1 Focus Point to take both Disengage and Dash as a Bonus Action, and your jump distance is doubled for the turn.",
  "Wild Companion": "Magic action: expend a spell slot or a use of Wild Shape to cast Find Familiar without Material components. The familiar is Fey and disappears when you finish a Long Rest.",
  "Pact of the Blade": "Bonus Action: conjure a pact weapon or bond with a magic weapon you touch. You're proficient with it, can use Charisma for its attack and damage rolls, and can make it deal Necrotic, Psychic or Radiant damage.",
  "Pact of the Chain": "You learn Find Familiar and can cast it as a Magic action without a slot; your familiar can take special forms (imp, pseudodragon, quasit, sprite, skeleton …) and can make an attack with its Reaction when you take the Attack action.",
  "Pact of the Tome": "A Book of Shadows appears: it holds three cantrips and two level 1 ritual spells (from any class) that you always have prepared, and it can be your Spellcasting Focus."
};
function xfSpText(id, name) { const s = SPECIES[id]; return lookup(name, [speciesSlug(s)].filter(Boolean)); }
function xfSpRow(c, id, name, lvl) {
  const k = "sp:" + id + "||" + name, on = (c.extraFeats || []).includes(k), open = (S.ui.xfDesc || []).includes(k);
  return `<div class="xfrow ${on ? "on" : ""}"><label class="xfpick"><input type="checkbox" data-act="xfToggle" data-k="${esc(k)}" ${on ? "checked" : ""}><b>${esc(name)}</b>${lvl > 1 ? `<span class="small muted">level ${lvl}</span>` : ""}</label>
    <a href="#" class="small" data-act="xfDesc" data-k="${esc(k)}">${open ? "▾ hide" : "▸ read"}</a>${open ? `<div class="desc xfdesc">${para(xfSpText(id, name)) || '<span class="muted small">No description imported.</span>'}</div>` : ""}</div>`;
}
function xfKey(cls, sub, name) { return [cls, sub || "", name].join("|"); }
function xfText(cls, sub, name) {
  return sub ? lookup(name, [subclassSlug(cls, sub), classSlug(cls)].filter(Boolean), subDesc(cls, sub, name)) : lookup(name, [classSlug(cls)].filter(Boolean), CLASS_OPT_DESC[name] || "");
}
function xfRow(c, cls, sub, name, lvl) {
  const k = xfKey(cls, sub, name), on = (c.extraFeats || []).includes(k), open = (S.ui.xfDesc || []).includes(k);
  const txt = open ? xfText(cls, sub, name) : "";
  return `<div class="xfrow ${on ? "on" : ""}"><label class="xfpick"><input type="checkbox" data-act="xfToggle" data-k="${esc(k)}" ${on ? "checked" : ""}><b>${esc(name)}</b>${lvl ? `<span class="small muted">level ${lvl}</span>` : ""}</label>
    <a href="#" class="small" data-act="xfDesc" data-k="${esc(k)}">${open ? "▾ hide" : "▸ read"}</a>${open ? `<div class="desc xfdesc">${para(txt) || '<span class="muted small">No description imported.</span>'}</div>` : ""}</div>`;
}
function featLevels(features) {
  const out = []; for (const lv of Object.keys(features).map(Number).sort((a, b) => a - b)) for (const n of features[lv]) if (!n.startsWith("@")) out.push([n, lv]);
  return out;
}
// extra feats (from your DM, a magic item, a variant rule …) — they count like any other feat
function bonusFeatsCard(c, D) {
  const list = (c.bonusFeats || []).filter(f => f && f.name), cat = S.ui.bfCat || "origin", n = (c.bonusFeats || []).length;
  const tabs = [["origin", "Origin feats"], ["style", "Fighting Style feats"], ["general", "General feats"]];
  return `<div class="card"><h3>Extra feats</h3><p class="small muted">Feats you get on top of your normal ones (from your DM, a magic item, a house rule …). They work like any other feat: ability increases, picks and uses all count.</p>
    ${list.length ? list.map(f => { const i = c.bonusFeats.indexOf(f), fi = featInfo(f.name); return `<div class="lvl"><div class="row"><b>${esc(f.name)}</b><span class="chip">${esc((FEAT_CATS[fi?.cat] || "Feat").replace(/ feats$/, " feat"))}</span>
      <a href="#" class="small" data-act="featInfoTog" data-id="bf${i}" data-v="${esc(f.name)}">${S.ui.featInfo === "bf" + i ? "▾ hide" : "▸ details"}</a><button class="small ghost right" data-act="bfDel" data-i="${i}">✕ Remove</button></div>
      ${S.ui.featInfo === "bf" + i ? `<div class="desc">${para(featDesc(f.name)) || '<span class="muted">No description imported.</span>'}</div>` : ""}${featPicks("bonusFeats." + i, f, D)}</div>`; }).join("") : ""}
    <div class="row bftabs" style="margin:10px 0 4px"><b class="small">＋ Add a feat:</b>${tabs.map(([k, l]) => `<button class="small ${cat === k ? "" : "ghost"}" data-act="bfCat" data-k="${k}">${l}</button>`).join("")}</div>
    ${featSelect("bonusFeats." + n, null, [cat])}</div>`;
}
function bExtra(c, D) {
  const mine = c.extraFeats || [], open = S.ui.xfOpen || [];
  const nameOf = k => { const x = xfParse(k); return `${esc(x.name)} <span class="muted">(${esc(xfSource(x)?.name || "?")})</span>`; };
  let h = `<div class="card"><h3>Extra features</h3><p class="small muted">Take features from any class, subclass or species — for example Divine Sense from the Paladin or an Elf's Fey Ancestry. Ticked features appear on your play sheet under Features. If the feature has uses (Rage, Breath Weapon, Channel Divinity …) they appear under Resources, counted with your character level; "… Spells" features add their spells. Otherwise tap ✎ on the feature to give it uses per rest.</p>
    ${mine.length ? `<div>${mine.map(k => `<span class="chip acc">${nameOf(k)} <a href="#" data-act="xfRemove" data-k="${esc(k)}">✕</a></span>`).join("")}</div>` : `<p class="muted small">Nothing added yet.</p>`}</div>`;
  h += bonusFeatsCard(c, D);
  for (const [cls, C] of Object.entries(CLASSES)) {
    const n = mine.filter(k => k.startsWith(cls + "|")).length, isOpen = open.includes(cls);
    h += `<details class="card xfcls" ${isOpen ? "open" : ""}><summary data-act="xfOpen" data-k="${cls}"><b>${esc(C.name)}</b>${n ? ` <span class="chip acc">${n} added</span>` : ""}</summary>`;
    if (isOpen) {
      h += `<div class="xflist">${featLevels(C.features).map(([f, lv]) => xfRow(c, cls, "", f, lv)).join("")}${(CLASS_OPTIONS[cls] || []).map(f => xfRow(c, cls, "", f, 0)).join("")}</div>`;
      const subs = Object.entries(C.subclasses).sort((a, b) => (a[1].legacy ? 1 : 0) - (b[1].legacy ? 1 : 0) || a[1].name.localeCompare(b[1].name));
      h += `<p class="small muted" style="margin:10px 0 4px">Subclasses</p>` + subs.map(([sk, s]) => {
        const key = cls + ":" + sk, so = open.includes(key), sn = mine.filter(k => k.startsWith(cls + "|" + sk + "|")).length;
        return `<details class="xfsub" ${so ? "open" : ""}><summary data-act="xfOpen" data-k="${key}"><b>${esc(s.name)}</b>${s.legacy ? ` <span class="small muted">${esc(s.src || "2014")}</span>` : s.src ? ` <span class="small muted">${esc(s.src)}</span>` : ""}${sn ? ` <span class="chip acc">${sn}</span>` : ""}</summary>
          ${so ? `<div class="xflist">${featLevels(s.features).map(([f, lv]) => xfRow(c, cls, sk, f, lv)).join("")}</div>` : ""}</details>`;
      }).join("");
    }
    h += `</details>`;
  }
  // species
  const spOpen = open.includes("species"), nsp = mine.filter(k => k.startsWith("sp:")).length;
  h += `<details class="card xfcls" ${spOpen ? "open" : ""}><summary data-act="xfOpen" data-k="species"><b>Species</b>${nsp ? ` <span class="chip acc">${nsp} added</span>` : ""}</summary>`;
  if (spOpen) h += Object.entries(SPECIES).sort((a, b) => (a[1].legacy ? 1 : 0) - (b[1].legacy ? 1 : 0) || a[1].name.localeCompare(b[1].name)).map(([id, s]) => {
    const key = "sp:" + id, so = open.includes(key), sn = mine.filter(k => k.startsWith(key + "||")).length;
    const traits = Object.entries(s.traits || {}).flatMap(([lv, a]) => a.map(t => [t, +lv]));
    return `<details class="xfsub" ${so ? "open" : ""}><summary data-act="xfOpen" data-k="${key}"><b>${esc(s.name)}</b>${s.legacy && s.src ? ` <span class="small muted">${esc(s.src)}</span>` : ""}${sn ? ` <span class="chip acc">${sn}</span>` : ""}</summary>
      ${so ? `<div class="xflist">${traits.map(([t, lv]) => xfSpRow(c, id, t, lv)).join("")}</div>` : ""}</details>`;
  }).join("");
  return h + `</details>`;
}

// ---------- equipment ----------
function bEquipment(c, D) {
  return `<div class="grid g2"><div class="card"><h3>Armor</h3>
    <div class="row"><label>Armor ${armorSelect(c, D)}</label>
    <label><input type="checkbox" ${bindA("shield")} ${c.shield ? "checked" : ""}> Shield (+2)${D.armorTraining.includes("Shields") ? "" : ' <span class="warn small">untrained</span>'}</label>
    <label>Other AC bonus ${inp("acBonus", +c.acBonus || 0, { type: "number" })}</label></div>
    <p>AC: <span class="big">${D.ac}</span> <span class="muted small">Your training: ${D.armorTraining.join(", ") || "none"}</span></p>
    ${D.armor.kind !== "none" ? `<p class="small">${esc(armorInfo(D.armor, D))}</p>` : ""}
    <h3>Coins</h3><div class="row">${["cp", "sp", "ep", "gp", "pp"].map(k => `<label>${k.toUpperCase()} ${inp("coins." + k, +c.coins[k] || 0, { type: "number" })}</label>`).join("")}</div>
    <h3 style="margin-top:12px">Misc. bonuses</h3><div class="row"><label>Initiative ${inp("initBonus", +c.initBonus || 0, { type: "number" })}</label><label>Speed ${inp("speedBonus", +c.speedBonus || 0, { type: "number" })}</label><label>Max HP ${inp("hpBonus", +c.hpBonus || 0, { type: "number" })}</label></div>
  </div>
  <div class="card"><h3>Weapons & attacks</h3>
    <table class="t"><tr><th>Name</th><th>Weapon</th><th class="num">Magic</th><th class="num">Hit</th><th>Damage</th><th></th></tr>
    ${c.weapons.map((w, i) => `<tr><td>${inp(`weapons.${i}.name`, w.name, { style: "width:120px" })}</td><td>${sel(`weapons.${i}.base`, w.base, WEAPONS.map(x => x.name))}</td>
      <td class="num">${inp(`weapons.${i}.magic`, +w.magic || 0, { type: "number", style: "width:50px" })}</td><td class="num"><b>${sgn(D.attacks[i].hit)}</b></td><td class="small">${esc(D.attacks[i].dmg)}</td>
      <td><button class="small ghost" data-act="del" data-p="weapons" data-i="${i}">✕</button></td></tr>
      <tr><td colspan="6" class="small muted" style="border-bottom:2px solid var(--line)">${esc(D.attacks[i].props)} · ability ${sel(`weapons.${i}.abil`, w.abil || "auto", [["auto", "auto"], ...ABILITIES.map(a => [a, ABBR[a]])])} · proficient ${sel(`weapons.${i}.prof`, w.prof === true ? "y" : w.prof === false ? "n" : "", [["", "auto"], ["y", "yes"], ["n", "no"]], { attr: 'data-tri' })} · extra damage ${inp(`weapons.${i}.extra`, w.extra || "", { ph: "e.g. 1d6 fire", style: "width:110px" })} · <label title="Second weapon in the other hand: only the dice on damage (Two-Weapon Fighting adds the modifier back)"><input type="checkbox" data-act="wpnOff" data-i="${i}" ${w.offhand ? "checked" : ""}> off-hand (no modifier on damage)</label></td></tr>`).join("")}</table>
    <div class="row" style="margin-top:8px"><select id="addw">${WEAPONS.map(w => `<option>${w.name}</option>`).join("")}</select><button class="small" data-act="addWeapon">Add weapon</button></div>
  </div></div>
  ${startEquipCard(c, D)}
  <div class="card"><h3>Equipment & items</h3>
    <table class="t"><tr><th>Item</th><th class="num">Qty</th><th>Notes</th><th></th></tr>
    ${c.items.map((it, i) => `<tr><td>${inp(`items.${i}.name`, it.name, { style: "width:100%" })}</td><td class="num">${inp(`items.${i}.qty`, +it.qty || 1, { type: "number", style: "width:60px" })}</td><td>${inp(`items.${i}.note`, it.note || "", { style: "width:100%" })}</td><td style="white-space:nowrap">${it.desc || it.img ? `<button class="small ghost" data-act="itemInfo" data-i="${i}" title="Description">${it.img ? `<img src="${it.img}" style="width:22px;height:22px;object-fit:cover;border-radius:4px;vertical-align:middle">` : "ⓘ"}</button>` : ""}<button class="small ghost" data-act="del" data-p="items" data-i="${i}">✕</button></td></tr>`).join("")}</table>
    <div class="row" style="margin-top:8px"><button data-act="shopOpen">🛒 Shop</button><button class="small ghost" data-act="addItem">+ Add item by hand</button></div>
  </div>`;
}

function armorInfo(a, D) {
  const kind = { light: "Light", medium: "Medium", heavy: "Heavy" }[a.kind];
  const parts = [kind + " armor", "AC " + a.base + (a.kind === "light" ? " + Dex" : a.kind === "medium" ? " + Dex (max 2)" : "")];
  if (a.str) parts.push(`needs Str ${a.str}` + (D && D.score.str < a.str ? " ✗ (−10 ft speed)" : " ✓"));
  if (a.stealth) parts.push("Disadvantage on Stealth");
  if (D && !D.armorTraining.includes(kind + " armor")) parts.push("✗ NOT trained: Disadvantage on Str/Dex rolls and no spellcasting");
  return parts.join(" · ");
}
function armorSelect(c, D) {
  const groups = [["light", "Light armor"], ["medium", "Medium armor"], ["heavy", "Heavy armor"]];
  return `<select ${bindA("armor")}><option value="" ${!c.armor ? "selected" : ""}>No armor</option>${groups.map(([k, l]) => {
    const trained = D.armorTraining.includes(l);
    return `<optgroup label="${l}${trained ? "" : " — not trained"}">${Object.entries(ARMOR).filter(([id, a]) => a.kind === k).map(([id, a]) =>
      `<option value="${id}" ${c.armor === id ? "selected" : ""}>${a.name} — AC ${a.base}${k === "light" ? "+Dex" : k === "medium" ? "+Dex(2)" : ""}${a.str ? " · Str " + a.str : ""}${a.stealth ? " · Stealth dis." : ""}</option>`).join("")}</optgroup>`;
  }).join("")}</select>`;
}
function equipOptions(c, D, which) {
  // which: "class" | "bg"
  const line = l => l.map(esc).join(", ");
  const cur = (c.startEquip || {})[which] || "";
  const name = which === "class" ? "sec" : "seb";
  let opts;
  if (which === "class") { const ce = D.startCls ? START_EQUIP.class[D.startCls] : null; if (!ce) return ""; opts = Object.entries(ce); }
  else { const be = START_EQUIP.background[c.background.id]; if (!be) return ""; opts = [["A", be], ["B", [START_EQUIP.backgroundGold + " GP"]]]; }
  return opts.map(([k, l]) => `<label class="eqopt ${cur === k ? "on" : ""}"><input type="radio" name="${name}" data-act="seOpt" data-w="${which}" value="${k}" ${cur === k ? "checked" : ""}> <b>${k}:</b> ${line(l)}</label>`).join("")
    + `<label class="eqopt ${!cur ? "on" : ""}"><input type="radio" name="${name}" data-act="seOpt" data-w="${which}" value="" ${!cur ? "checked" : ""}> <span class="muted">None (I'll add equipment myself)</span></label>`;
}
function startEquipCard(c, D) {
  const ce = D.startCls ? START_EQUIP.class[D.startCls] : null, be = START_EQUIP.background[c.background.id];
  if (!ce && !be) return `<div class="card"><h3>Starting equipment</h3><p class="muted small">Choose a class and background first.</p></div>`;
  return `<div class="card"><h3>Starting equipment</h3><p class="small muted">Pick an option — its contents are added to your weapons, armor, items and coins right away. Switching swaps them out.</p>
    ${ce ? `<p><b>${CLASSES[D.startCls].name}</b></p>${equipOptions(c, D, "class")}` : ""}
    ${be ? `<p style="margin-top:8px"><b>${esc(BACKGROUNDS[c.background.id].name)}</b></p>${equipOptions(c, D, "bg")}` : ""}</div>`;
}
// add an equipment option; everything added is tagged with its source so switching options removes it again
function applyStartEquip(c, list, src) {
  c.startEquip ||= {}; c.startGold ||= {};
  if (src) {
    c.weapons = c.weapons.filter(w => w.src !== src);
    c.items = c.items.filter(it => it.src !== src);
    c.coins.gp = Math.max(0, (+c.coins.gp || 0) - (c.startGold[src] || 0)); c.startGold[src] = 0;
    if (c.armorSrc === src) { c.armor = ""; c.armorSrc = ""; }
    if (c.shieldSrc === src) { c.shield = false; c.shieldSrc = ""; }
  }
  for (const raw of list || []) {
    let m = raw.match(/^(\d+)\s*GP$/i); if (m) { c.coins.gp = (+c.coins.gp || 0) + +m[1]; if (src) c.startGold[src] += +m[1]; continue; }
    m = raw.match(/^(\d+)\s+(.*)$/); const qty = m ? +m[1] : 1; const name = m ? m[2] : raw;
    const w = WEAPONS.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (w) { c.weapons.push({ name: w.name, base: w.name, magic: 0, notes: qty > 1 ? "×" + qty : "", src }); continue; }
    const ak = Object.keys(ARMOR).find(k => k && ARMOR[k].name.toLowerCase() === name.toLowerCase());
    if (ak) { c.armor = ak; c.armorSrc = src; continue; }
    if (/^shield$/i.test(name)) { c.shield = true; c.shieldSrc = src; continue; }
    c.items.push({ name, qty, note: "", src });
  }
}

function bStory(c) {
  return `<div class="grid g2"><div class="card"><h3>Backstory</h3><textarea data-live="backstory" style="min-height:300px">${esc(c.backstory)}</textarea>
    <h3 style="margin-top:12px">Notes</h3><textarea data-live="notes" style="min-height:160px">${esc(c.notes)}</textarea></div>
  <div class="card"><h3>Backstory image</h3>${c.storyImage ? `<img src="${c.storyImage}" style="max-width:100%;max-height:300px;border-radius:8px;display:block;margin-bottom:8px">` : '<p class="muted">Optional — shown next to the backstory on page 2.</p>'}
    <div class="row"><button data-act="img" data-k="storyImage">Upload</button>${c.storyImage ? `<button class="ghost" data-act="imgdel" data-k="storyImage">Remove</button>` : ""}</div>
    <h3 style="margin-top:16px">Custom features / items with uses</h3>
    <p class="small muted">Magic items, boons from the DM, companions… They show up on the sheet and in the PDF.</p>
    ${(c.custom || []).map((cf, i) => `<div class="lvl"><div class="row">${inp(`custom.${i}.name`, cf.name, { ph: "Name", style: "flex:1" })}<label>Uses ${inp(`custom.${i}.uses`, +cf.uses || 0, { type: "number" })}</label>${sel(`custom.${i}.reset`, cf.reset || "LR", [["LR", "Long rest"], ["SR", "Short rest"], ["-", "—"]])}<button class="small ghost" data-act="del" data-p="custom" data-i="${i}">✕</button></div>
      <textarea data-live="custom.${i}.text" style="min-height:60px;margin-top:6px" placeholder="Description">${esc(cf.text || "")}</textarea></div>`).join("")}
    <button class="small" data-act="addCustom">+ Add custom feature</button></div></div>`;
}
