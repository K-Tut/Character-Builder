"use strict";
/* ============================================================
   D&D 2024 Character Builder — app logic
   ============================================================ */
const S = { wiki: { pages: {}, spells: {} }, idx: null, chars: [], char: null, draft: null, view: "home", tab: "basics", sheetTab: "features", modal: null, ui: {} };

// ---------- helpers ----------
// fair die roll from the device's cryptographic random generator (rejection sampling avoids any bias)
function rollDie(sides) {
  const a = new Uint32Array(1), lim = Math.floor(0x100000000 / sides) * sides; let x;
  do { crypto.getRandomValues(a); x = a[0]; } while (x >= lim);
  return 1 + (x % sides);
}
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const norm = s => String(s || "").toLowerCase().replace(/[’'`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const sgn = n => (n >= 0 ? "+" : "") + n;
const modOf = s => Math.floor((s - 10) / 2);
const clone = o => JSON.parse(JSON.stringify(o));
const at = (arr, l) => Array.isArray(arr) ? (arr[Math.min(Math.max(l, 1), 20) - 1] || 0) : 0;
const val = (spec, l, D) => typeof spec === "function" ? spec(l, D) : Array.isArray(spec) ? at(spec, l) : (spec || 0);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const ABBR = { str: "Str", dex: "Dex", con: "Con", int: "Int", wis: "Wis", cha: "Cha" };

function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.add("hidden"), 2200); }

async function api(path, opts = {}) {
  const r = await fetch(path.replace(/^\//, ""), { headers: { "Content-Type": "application/json" }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  return r.json();
}

// ---------- wiki index ----------
function stripSource(t) { return String(t || "").split("\n").filter(l => !/^source\s*:/i.test(l.trim())).join("\n").trim(); }
function headingKeys(t) {
  let base = t.replace(/^level\s*\d+\s*[:.\-–]\s*/i, "");
  const keys = new Set([norm(base), norm(base.replace(/\(.*?\)/g, ""))]);
  if (base.includes(":")) keys.add(norm(base.split(":").pop()));
  return [...keys].filter(Boolean);
}
const HB_VARIANTS = [
  { name: "Guidance (limited)", base: "Guidance", limit: "mod", note: "House rule version: works exactly like Guidance, but you can cast it only a number of times equal to your spellcasting ability modifier (minimum 1). You regain all uses when you finish a Long Rest.",
    fallback: { level: 0, school: "Divination", time: "Action", range: "Touch", comp: "V, S", dur: "Concentration, up to 1 minute", conc: true, classes: ["cleric", "druid", "artificer"], text: "" } }
];
function buildIndex() {
  const idx = { sec: {}, pages: {}, spell: {}, spellList: [] };
  const fromSlug = slug => slug.split(":").pop().split("-").map((w, i) => i && ["of", "the", "and", "or", "in", "to", "a", "with", "from"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  for (const [slug, p] of Object.entries(S.wiki.pages || {})) {
    if (!p.title) p.title = fromSlug(slug);
    (idx.pages[p.cat] ||= []).push({ slug, title: p.title, n: norm(p.title) });
    for (const [t, txt] of p.sections || []) {
      if (!t || !txt) continue;
      for (const k of headingKeys(t)) (idx.sec[k] ||= []).push({ slug, text: txt, cat: p.cat });
    }
  }
  for (const [slug, s] of Object.entries(S.wiki.spells || {})) {
    if (s.level === null || s.level === undefined) continue;
    if (!s.name) s.name = fromSlug(slug);
    idx.spell[norm(s.name)] = s; idx.spellList.push(s);
  }
  // house-rule variants that ship with the app (built from the imported original, so no book text lives in the app)
  for (const v of HB_VARIANTS) { const k = norm(v.name); if (idx.spell[k]) continue; const o = idx.spell[norm(v.base)] || v.fallback;
    const s = { ...o, ...v, text: (o.text ? o.text + "\n\n" : "") + v.note, variant: true }; delete s.fallback; idx.spell[k] = s; idx.spellList.push(s); }
  for (const s of S.customSpells || []) { const o = { ...s, custom: true }; const k = norm(o.name); if (idx.spell[k]) idx.spellList = idx.spellList.filter(x => norm(x.name) !== k); idx.spell[k] = o; idx.spellList.push(o); }
  idx.spellList.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  S.idx = idx; idx.feats = null;
}
const isLegacyPage = p => /:legacy-/.test(p.slug || p);
function findPage(cat, name, exclude, fuzzy) {
  const list = (S.idx.pages[cat] || []).filter(p => !exclude || !exclude(p));
  const n = norm(name); if (!n) return null;
  let hit = list.find(p => p.n === n) || list.find(p => p.n.endsWith(" " + n) || p.n.startsWith(n + " ")) || list.find(p => p.n.includes(n));
  if (!hit && fuzzy) {
    const stop = new Set(["of", "the", "path", "college", "domain", "circle", "oath", "warrior", "patron", "sorcery", "and"]);
    const toks = n.split(" ").filter(t => !stop.has(t));
    let best = 0;
    for (const p of list) { const sc = toks.filter(t => p.n.split(" ").includes(t)).length; if (sc > best) { best = sc; hit = p; } }
  }
  return hit ? hit.slug : null;
}
function pageText(slug) { const p = S.wiki.pages[slug]; return p ? stripSource(p.text.replace(/^##\s*/gm, "")) : ""; }
function lookup(name, slugs = [], fb = "") {
  const keys = headingKeys(name);
  for (const k of keys) {
    const arr = S.idx.sec[k]; if (!arr) continue;
    for (const s of slugs) { const h = arr.find(a => a.slug === s); if (h) return stripSource(h.text); }
  }
  if (fb) return fb;
  for (const k of keys) {
    const arr = S.idx.sec[k]; if (!arr) continue;
    const h = arr.find(a => a.cat !== "spell" && !isLegacyPage(a.slug)) || arr.find(a => a.cat !== "spell") || arr[0]; if (h) return stripSource(h.text);
  }
  return "";
}
// used when no rules text is loaded: tells cantrips from levelled spells for species magic
const KNOWN_CANTRIPS = new Set(["acid splash", "blade ward", "booming blade", "chill touch", "control flames", "create bonfire", "dancing lights", "druidcraft", "eldritch blast", "elementalism", "fire bolt", "friends", "frostbite", "green flame blade", "guidance", "gust", "infestation", "light", "lightning lure", "mage hand", "magic stone", "mending", "message", "mind sliver", "minor illusion", "mold earth", "poison spray", "prestidigitation", "primal savagery", "produce flame", "ray of frost", "resistance", "sacred flame", "shape water", "shillelagh", "shocking grasp", "sorcerous burst", "spare the dying", "starry wisp", "sword burst", "thaumaturgy", "thorn whip", "thunderclap", "toll the dead", "true strike", "vicious mockery", "word of radiance"]);
// a copied/edited spell keeps the rules of its original ("Divine Smite (homebrew)" still smites)
function spellBaseOf(name) { const si = spellInfo(name); if (si?.base) return si.base; const m = String(name || "").match(/^(.*) \((homebrew|copy)\)$/i); return m ? m[1] : ""; }
// damage type of a homebrew copy: the one picked in the editor, else the first damage type in its text
function spellDType(name, fallback) { const si = spellInfo(name); if (!si || !(si.base || spellBaseOf(name))) return fallback; return si.dtype || (typeof dtFrom === "function" && dtFrom(si.text)) || fallback; }
// the names on this character that work like `rule` (the spell itself and its copies)
function spellsLike(c, D, rule) { const r = norm(rule), out = [];
  D.alwaysSpells.concat(c.spells).forEach(s => { const n = s.name; if (out.some(x => norm(x) === norm(n))) return; if (norm(n) === r || norm(spellBaseOf(n)) === r) out.push(n); }); return out; }
function spellInfo(name) { return S.idx.spell[norm(name)] || (S.char?.homebrewSpells || {})[norm(name)] || null; }
function classSlug(cls) { return S.wiki.pages[cls + ":main"] ? cls + ":main" : findPage(cls, CLASSES[cls].name); }
function subclassSlug(cls, sub) { const sc = CLASSES[cls].subclasses[sub]; if (!sc) return null;
  if (sc.legacy) return S.wiki.pages[sc.slug] ? sc.slug : null;
  return findPage(cls, sc.name, p => p.slug.endsWith(":main") || isLegacyPage(p), true); }
// Build → Extra features: keys are "cls|sub|feature" or "sp:<species id>||trait"
function xfParse(k) { const [a, sub, name] = String(k).split("|"); return a.startsWith("sp:") ? { sp: a.slice(3), name } : { cls: a, sub, name }; }
function xfSource(x) { return x.sp ? SPECIES[x.sp] : x.sub ? CLASSES[x.cls]?.subclasses[x.sub] : CLASSES[x.cls]; }
// options that need another feature's resource to be usable
const XF_RES = { "Divine Sense": ["paladin", "channel"], "Divine Spark": ["cleric", "channel"], "Turn Undead": ["cleric", "channel"], "Flurry of Blows": ["monk", "focus"], "Patient Defense": ["monk", "focus"], "Step of the Wind": ["monk", "focus"], "Wild Companion": ["druid", "wildshape"] };
function subChoice(c, ch) { const v = (c.pools?.[ch.key] || [])[0]; return ch.options.includes(v) ? v : ""; }
function speciesSlug(sp) { if (!sp) return null; if (sp.legacy) return S.wiki.pages[sp.slug] ? sp.slug : null; return findPage("species", sp.name, isLegacyPage); }

// ---------- feat catalog: built-in feats + every feat page from the wiki ----------
const FEAT_CATS = { origin: "Origin feats", general: "General feats", style: "Fighting Style feats", boon: "Epic Boon feats", other: "Other feats" };
function parseFeatAbil(t) {
  const m = String(t).match(/[^.\n]*(?:score[s]? by 1|by 1, to a maximum of)[^.\n]*/i); if (!m) return null;
  const s = m[0].toLowerCase();
  if (/one ability score of your choice|any ability|one of your ability scores/.test(s)) return ABILITIES.slice();
  const out = ABILITIES.filter(a => s.includes(ABILITY_NAMES[a].toLowerCase()));
  return out.length ? out : null;
}
function normSource(x) {
  x = String(x).trim().replace(/\s*\(.*$/, "").replace(/[,;].*$/, "");
  if (/^(phb|player'?s handbook|player’s handbook)( 2024)?$/i.test(x) || /player'?s handbook/i.test(x)) return "Player's Handbook";
  if (/faer[uû]n|forgotten realms/i.test(x)) return "Heroes of Faerûn";
  if (/eberron|artificer/i.test(x)) return "Eberron: Forge of the Artificer";
  return x;
}
function featCatalog() {
  if (S.idx.feats) return S.idx.feats;
  const map = {};
  for (const [n, fd] of Object.entries(FEATS)) map[norm(n)] = { name: n, cat: fd.cat, abil: fd.abil || null, source: fd.src || "Player's Handbook", builtin: true };
  for (const p of S.idx.pages.feat || []) {
    if (/:all$/.test(p.slug) || /\ball\b/i.test(p.title)) continue;
    const page = S.wiki.pages[p.slug]; const t = page.text || "";
    const e = map[p.n] || (map[p.n] = { name: p.title, builtin: false });
    e.slug = p.slug;
    const catM = t.match(/\b(Origin|General|Fighting Style|Epic Boon)\s+Feat/i);
    if (!e.builtin && catM) e.cat = { "origin": "origin", "general": "general", "fighting style": "style", "epic boon": "boon" }[catM[1].toLowerCase()];
    if (!e.cat) e.cat = "other";
    const srcM = t.match(/Source:\s*([^\n]+)/i); if (srcM) e.source = normSource(srcM[1]);
    if (!e.abil) e.abil = parseFeatAbil(t);
    const pre = t.match(/Prerequisite[s]?:\s*([^\n)]+)/i); if (pre) e.prereq = pre[1].trim();
  }
  for (const e of Object.values(map)) e.source = e.source || "Player's Handbook";
  return S.idx.feats = map;
}
function featInfo(name) { return featCatalog()[norm(name)] || null; }
function featDesc(name) { const fi = featInfo(name); return fi && fi.slug ? pageText(fi.slug) : (lookup(name) || FEATS[name]?.desc || ""); }

// ---------- character model ----------
function newChar() {
  return {
    v: 1, id: "c" + Date.now().toString(36), name: "New Hero", player: "",
    species: { id: "", choice: "", size: "" }, speciesFeat: null,
    background: { id: "", mode: "21", plus2: "", plus1: "", tool: "" }, bgFeat: { picks: {} },
    abilMethod: "pointbuy", base: { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 },
    levels: [], subclasses: {}, pools: {}, spells: [], skillAbil: {},
    armor: "", shield: false, acBonus: 0, initBonus: 0, speedBonus: 0, hpBonus: 0,
    weapons: [], items: [], coins: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
    languages: "Common", langExtra: "", optChoices: {}, otherProfs: "", phys: { age: "", height: "", weight: "", eyes: "", hair: "", skin: "", alignment: "" },
    backstory: "", notes: "", portrait: "", storyImage: "", thumb: "",
    custom: [], featureMeta: {},
    play: { hp: null, temp: 0, used: {}, slots: {}, pact: 0, hd: {}, ds: { s: 0, f: 0 }, exhaustion: 0, inspiration: false, conditions: [] }
  };
}

// effective background (normal, with swapped origin feat, or fully custom)
function bgData(c) {
  const b = c.background || {};
  if (b.id === "custom") return { id: "custom", name: b.customName || "Custom background", abil: ABILITIES, feat: b.featOverride || "", skills: (b.skills || []).slice(0, 2), tool: b.tool || "", custom: true };
  const base = BACKGROUNDS[b.id]; if (!base) return null;
  return { ...base, id: b.id, origFeat: base.feat, feat: b.swapFeat ? (b.featOverride || "") : base.feat, featChanged: !!b.swapFeat, tool: base.tool.startsWith("One") ? (b.tool || base.tool) : base.tool };
}

// collect all feats (with ability choices) the character has
function allFeats(c) {
  const out = [];
  const bg = bgData(c);
  if (bg && bg.feat) {
    const m = bg.feat.match(/^(.*?)\s*\((.*)\)$/);
    const name = m ? m[1] : bg.feat;
    const picks = { ...(c.bgFeat.picks || {}) }; if (m) picks.list = m[2];
    out.push({ name, picks, src: "Background (" + bg.name + ")", origin: true, path: "bgFeat" });
  }
  return out.concat(restFeats(c));
}
function restFeats(c) {
  const out = [];
  for (const key in c.optChoices || {}) {
    const [pk, opt] = key.split("|"); const ch = c.optChoices[key];
    if (ch && ch.feat && ch.feat.name && (c.pools[pk] || []).includes(opt)) out.push({ ...ch.feat, src: opt, path: "optChoices." + key + ".feat" });
  }
  if (SPECIES[c.species.id]?.extraOriginFeat && c.speciesFeat?.name) out.push({ ...c.speciesFeat, src: "Species (Versatile)", origin: true, path: "speciesFeat" });
  c.levels.forEach((lv, i) => {
    if (lv.asi?.mode === "feat" && lv.asi.feat?.name) out.push({ ...lv.asi.feat, src: CLASSES[lv.cls].name + " lvl " + classLevelAt(c, i), path: "levels." + i + ".asi.feat" });
  });
  (c.bonusFeats || []).forEach((f, i) => { if (f && f.name) out.push({ ...f, src: "Extra feat", path: "bonusFeats." + i }); });
  if (typeof itemFeats === "function") itemFeats(c).forEach(f => { if (!out.some(x => norm(x.name) === norm(f.name))) out.push(f); });
  return out;
}
function classLevelAt(c, i) { let n = 0; for (let j = 0; j <= i; j++) if (c.levels[j].cls === c.levels[i].cls) n++; return n; }

// ---------- DERIVE: everything computed ----------
const GUN_MAG = { Pistol: 2, Musket: 1 };   // shots before you must reload (change per gun on the sheet)
// optional rule: every Fighter gets the Battle Master's maneuvers (superiority dice + maneuver picks) from level 3; Battle Master itself is then not available
function optBM(c, D) { return !!c.optManeuvers && (D.cls.fighter || 0) >= 3 && c.subclasses.fighter !== "battlemaster"; }
const OPT_BM_FEATS = ["Combat Superiority", "Improved Combat Superiority", "Relentless", "Ultimate Combat Superiority"];
function wpnCondKey(w) { return "wx_" + norm(w.name).replace(/ /g, "_"); }
function derive(c) {
  const D = { c, warnings: [] };
  D.level = c.levels.length;
  D.pb = 2 + Math.floor((Math.max(D.level, 1) - 1) / 4);
  D.cls = {}; c.levels.forEach(l => D.cls[l.cls] = (D.cls[l.cls] || 0) + 1);
  D.startCls = c.levels[0]?.cls || null;
  const sp = SPECIES[c.species.id];
  const spc = sp?.byChoice?.[c.species.choice] || {};
  D.species = sp; D.speciesChoice = spc;
  D.feats = allFeats(c);

  // ability scores
  const bonus = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  const bg = bgData(c);
  if (bg) {
    if (c.background.mode === "111") (bg.custom ? [...new Set(c.background.p111 || [])].slice(0, 3) : bg.abil).forEach(a => bonus[a] += 1);
    else { if (c.background.plus2) bonus[c.background.plus2] += 2; if (c.background.plus1 && c.background.plus1 !== c.background.plus2) bonus[c.background.plus1] += 1; }
  }
  let max30 = {};
  c.levels.forEach(lv => {
    const a = lv.asi; if (!a) return;
    if (a.mode === "asi") { if (a.t === "11") { if (a.a1) bonus[a.a1] += 1; if (a.a2) bonus[a.a2] += 1; } else if (a.a1) bonus[a.a1] += 2; }
  });
  D.feats.forEach(f => { const fi = featInfo(f.name); if (fi && fi.abil && f.abil) { bonus[f.abil] += 1; if (fi.cat === "boon") max30[f.abil] = 1; } });
  D.bonus = bonus; D.score = {}; D.mod = {};
  ABILITIES.forEach(a => { D.score[a] = Math.min((+c.base[a] || 8) + bonus[a], max30[a] ? 30 : 20); D.mod[a] = modOf(D.score[a]); });

  // subclass + per-class info
  D.subs = {};
  for (const k in D.cls) { const sk = c.subclasses[k]; if (sk && CLASSES[k].subclasses[sk]) D.subs[k] = CLASSES[k].subclasses[sk]; }
  // Winter Walker: climate defaults to Polar (the official version)
  if (c.subclasses.ranger === "winterwalker" && !(c.pools?.wwClimate || []).length) (c.pools ||= {}).wwClimate = ["Polar"];

  // pools (max counts)
  D.pools = {};
  const addPool = (key, n, ctx) => { if (!n) return; const p = D.pools[key] ||= { max: 0, ctxs: [] }; if (key === "mastery") p.max = Math.max(p.max, n); else p.max += n; if (ctx) p.ctxs.push(ctx); };
  for (const k in D.cls) {
    const C = CLASSES[k], l = D.cls[k];
    const nSk = k === D.startCls ? C.skills.n : (C.mc.skills || 0);
    if (nSk) addPool("skills:" + k, nSk, C);
    for (const pk in C.pools || {}) addPool(pk, at(C.pools[pk], l), C);
    const sub = D.subs[k]; if (sub) for (const pk in sub.pools || {}) addPool(pk, at(sub.pools[pk], l), C);
  }
  if (optBM(c, D)) addPool("maneuvers", at(CLASSES.fighter.subclasses.battlemaster.pools.maneuvers, D.cls.fighter), CLASSES.fighter);
  if (sp) for (const pk in sp.pools || {}) addPool(pk, sp.pools[pk]);
  if (sp?.skillChoice) addPool("spSkills", sp.skillChoice.n, { from: sp.skillChoice.from || ALL_SKILLS });
  addPool("langOrigin", 2);
  const picked = k => (c.pools[k] || []);

  // option effects (Protector, Magician...)
  D.fx = { cantrips: 0, armor: [], wprof: [], acArmored: 0 };
  for (const k in c.pools) for (const o of c.pools[k]) { const fx = OPTION_FX[o]; if (fx && D.pools[k]) { for (const f in fx) Array.isArray(fx[f]) ? D.fx[f].push(...fx[f]) : D.fx[f] += fx[f]; } }

  // proficiencies: skills
  const prof = new Set(), exp = new Set(), tools = new Set();
  if (bg) { bg.skills.forEach(s => prof.add(s)); if (bg.tool) tools.add(bg.tool); }
  (sp?.skills || []).forEach(s => prof.add(s));
  for (const k in D.subs) (D.subs[k].skills || []).forEach(s => prof.add(s));
  for (const k in D.pools) if (k.startsWith("skills:") || k === "skillsLore" || k === "keenSenses" || k === "skillful" || k === "primalKnowledge" || k === "spSkills" || POOLS[k]?.skill) picked(k).slice(0, D.pools[k].max).forEach(s => prof.add(s));
  fxProfs(c, prof, exp, tools);
  const featExp = [];
  D.feats.forEach(f => {
    const fd = FEATS[f.name] || {};
    if (f.name === "Skilled") (f.picks?.skills || []).forEach(s => SKILLS[s] ? prof.add(s) : tools.add(s));
    if (f.name === "Skill Expert" && f.picks?.skill) prof.add(f.picks.skill);
    (f.picks?.tools || []).forEach(t => tools.add(t)); (fd.tools || []).forEach(t => tools.add(t));
    if (fd.allSkills) ALL_SKILLS.forEach(s => prof.add(s));
    if (fd.allSkills && f.picks?.expert) featExp.push(f.picks.expert);
  });
  // feat picks that grant a proficiency or Expertise (Purple Dragon Rook, Zhentarim Tactics …)
  D.feats.forEach(f => (FEATS[f.name]?.picks || []).forEach(pk => { const v = f.picks?.[pk.key]; if (!v || !pk.grant) return; if (pk.grant === "prof") prof.add(v); else if (pk.grant === "exp") featExp.push(v); }));
  // proficiencies you entered in a feat yourself (Build → the feat → "Proficiencies from this feat")
  D.feats.forEach(f => { const g = f.picks?.gen; if (!g) return; (g.skills || []).forEach(s => prof.add(s)); (g.tools || []).forEach(t => tools.add(t)); (g.expertise || []).forEach(s => featExp.push(s)); });
  // Keen Mind / Observant: proficiency in the chosen skill, or Expertise if you already have it
  D.feats.forEach(f => { const s = f.picks?.lore || f.picks?.keen; if (!s) return; if (prof.has(s)) featExp.push(s); else prof.add(s); });
  D.profSkills = ALL_SKILLS.filter(s => prof.has(s));
  picked("expertise").slice(0, D.pools.expertise?.max || 0).forEach(s => prof.has(s) && exp.add(s));
  D.feats.forEach(f => { if (f.name === "Skill Expert" && f.picks?.expert && prof.has(f.picks.expert)) exp.add(f.picks.expert); });
  featExp.forEach(s => prof.has(s) && exp.add(s));
  // Pool context for expertise options
  if (D.pools.expertise) D.pools.expertise.ctxs = [{ profSkills: D.profSkills }];

  // saves
  D.saveProf = new Set(D.startCls ? CLASSES[D.startCls].saves : []);
  D.feats.forEach(f => { if (FEATS[f.name]?.saveFromAbil && f.abil) D.saveProf.add(f.abil); (f.picks?.gen?.saves || []).forEach(a => D.saveProf.add(a)); });
  fxApply(c, D, "saves");
  D.save = {}; ABILITIES.forEach(a => D.save[a] = D.mod[a] + (D.saveProf.has(a) ? D.pb : 0));
  fxApply(c, D, "savesBonus");

  // jack of all trades
  const jack = (D.cls.bard || 0) >= 2 ? Math.floor(D.pb / 2) : 0;
  D.skill = {};
  ALL_SKILLS.forEach(s => { const a = (c.skillAbil || {})[s] || SKILLS[s]; D.skill[s] = { v: D.mod[a] + (exp.has(s) ? 2 * D.pb : prof.has(s) ? D.pb : jack), p: prof.has(s), e: exp.has(s), a, bonus: [] }; });
  // Thaumaturge (Cleric) / Magician (Druid): + Wisdom modifier (min. +1) to two Intelligence skills
  const skillPlus = (skills, v, src) => skills.forEach(s => { D.skill[s].v += v; D.skill[s].bonus.push(`${sgn(v)} ${src}`); });
  if (D.cls.cleric && picked("divineOrder").includes("Thaumaturge")) skillPlus(["Arcana", "Religion"], Math.max(1, D.mod.wis), "Thaumaturge (Wis)");
  fxApply(c, D, "skills");
  if (D.cls.druid && picked("primalOrder").includes("Magician")) skillPlus(["Arcana", "Nature"], Math.max(1, D.mod.wis), "Magician (Wis)");
  // languages: Common + 2 standard + class languages + Deft Explorer + extras
  const langs = ["Common"]; D.langFrom = { Common: "everyone" };
  const addL = (l, src) => { l = String(l || "").trim(); if (l && !langs.some(x => x.toLowerCase() === l.toLowerCase())) { langs.push(l); D.langFrom[l] = src; } };
  picked("langOrigin").slice(0, 2).forEach(l => addL(l, "origin"));
  for (const k in D.cls) if (CLASS_LANGS[k]) addL(CLASS_LANGS[k], CLASSES[k].name);
  picked("langDeft").slice(0, D.pools.langDeft?.max || 0).forEach(l => addL(l, "Ranger: Deft Explorer"));
  picked("langRogue").slice(0, D.pools.langRogue?.max || 0).forEach(l => addL(l, "Rogue: Thieves' Cant"));
  String(c.langExtra || "").split(/[,;]/).forEach(l => addL(l, "added by you"));
  fxApply(c, D, "langs").forEach(([l, src]) => addL(l, src));
  D.languages = langs;
  D.skillAdv = typeof skillAdvantages === "function" ? skillAdvantages(c, D) : {};
  D.passive = { perception: 10 + D.skill.Perception.v, insight: 10 + D.skill.Insight.v, investigation: 10 + D.skill.Investigation.v };

  // armor & weapon training
  const armorT = new Set(), wT = new Set();
  for (const k in D.cls) {
    const C = CLASSES[k], src = k === D.startCls ? C : C.mc;
    (src.armor || []).forEach(x => armorT.add(x)); (src.wprof || []).forEach(x => wT.add(x)); (src.tools || []).forEach(x => tools.add(x));
    if (k !== D.startCls) C.wprof.forEach(x => x === "simple" && wT.add(x));
    const sub = D.subs[k]; if (sub) { (sub.armor || []).forEach(x => armorT.add(x)); (sub.wprof || []).forEach(x => wT.add(x)); (sub.tools || []).forEach(x => tools.add(x)); }
  }
  D.fx.armor.forEach(x => armorT.add(x)); D.fx.wprof.forEach(x => wT.add(x));
  D.feats.forEach(f => { const fd = FEATS[f.name] || {}; (fd.armor || []).forEach(x => armorT.add(x)); (fd.wprof || []).forEach(x => wT.add(x)); });
  fxApply(c, D, "training").forEach(e => e.kind === "armor" ? armorT.add(e.value) : wT.add(e.value));
  D.armorTraining = ["Light armor", "Medium armor", "Heavy armor", "Shields"].filter(x => armorT.has(x));
  D.wprof = wT;
  D.weaponText = wT.has("martial") ? "Simple and Martial weapons" : [wT.has("simple") && "Simple weapons", wT.has("martialFL") && "Martial weapons with Finesse or Light", wT.has("martialL") && "Martial weapons with Light", wT.has("martialRanged") && "Martial ranged weapons"].filter(Boolean).join(", ");
  D.tools = [...tools].filter(Boolean);

  // HP
  let hp = 0;
  c.levels.forEach((lv, i) => {
    const hd = CLASSES[lv.cls].hd;
    const g = i === 0 ? hd : (lv.hp ?? (hd / 2 + 1));
    hp += Math.max(1, g + D.mod.con);
  });
  if (sp?.hpPerLevel) hp += sp.hpPerLevel * D.level;
  D.feats.forEach(f => { const fd = FEATS[f.name] || {}; if (fd.hpPerLevel) hp += fd.hpPerLevel * D.level; if (fd.hpFlat) hp += fd.hpFlat; });
  for (const k in D.subs) if (D.subs[k].hpPerLevel) hp += D.subs[k].hpPerLevel * D.cls[k];
  hp += fxBonus(c, "hp") + fxBonus(c, "hplvl") * D.level;
  D.hpMax = Math.max(hp + (+c.hpBonus || 0), D.level ? 1 : 0);
  D.hitDice = Object.keys(D.cls).map(k => ({ die: "d" + CLASSES[k].hd, n: D.cls[k], cls: k }));
  // merge dice of same size
  const hdm = {}; D.hitDice.forEach(h => hdm[h.die] = (hdm[h.die] || 0) + h.n); D.hitDice = Object.entries(hdm).map(([die, n]) => ({ die, n }));

  // AC
  const arm = ARMOR[c.armor] || ARMOR[""];
  const unarmoredAbils = [];
  for (const k in D.cls) { (CLASSES[k].unarmored || []).forEach(a => unarmoredAbils.push([k, a])); (D.subs[k]?.unarmored || []).forEach(a => unarmoredAbils.push([k, a])); }
  let ac;
  const styles = picked("fightingStyle").concat((D.feats || allFeats(c)).filter(f => FEATS[f.name]?.cat === "style").map(f => f.name));
  if (arm.kind === "none") {
    ac = 10 + D.mod.dex;
    for (const [k, a] of unarmoredAbils) { if ((k === "monk" || (D.subs[k]?.noShield && D.subs[k].unarmored?.includes(a))) && c.shield) continue; ac = Math.max(ac, 10 + D.mod.dex + D.mod[a]); }
  } else if (arm.kind === "light") ac = arm.base + D.mod.dex;
  else if (arm.kind === "medium") ac = arm.base + Math.min(D.mod.dex, D.feats.some(f => f.name === "Medium Armor Master") ? 3 : 2);
  else ac = arm.base;
  if (c.shield) ac += 2;
  if (arm.kind !== "none" && styles.includes("Defense")) ac += 1;
  ac += +c.acBonus || 0;
  ac += fxBonus(c, "ac");
  D.ac = ac; D.armor = arm;
  if (arm.kind !== "none" && arm.kind !== "light" && !armorT.has(cap(arm.kind) + " armor")) D.warnings.push(`Not trained in ${arm.kind} armor`);
  if (arm.kind === "light" && !armorT.has("Light armor")) D.warnings.push("Not trained in light armor");

  // initiative / speed / senses
  D.init = D.mod.dex + (D.feats.some(f => f.name === "Alert") ? D.pb : 0) + jack + (+c.initBonus || 0);
  D.init += fxBonus(c, "init");
  if (D.subs?.ranger?.name === "Gloom Stalker" && (D.cls.ranger || 0) >= 3) { D.init += D.mod.wis; D.initFrom = (D.initFrom || []).concat("Dread Ambusher +" + D.mod.wis); }
  let speed = (spc.speed || sp?.speed || 30);
  for (const k in D.cls) {
    const C = CLASSES[k];
    if (C.speedBonus && !(k === "monk" && (arm.kind !== "none" || c.shield))) speed += C.speedBonus(D.cls[k]);
    if (k === "barbarian" && D.cls[k] >= 5 && arm.kind !== "heavy") speed += 10;
  }
  D.feats.forEach(f => speed += FEATS[f.name]?.speed || 0);
  speed += +c.speedBonus || 0;
  if (arm.str && D.score.str < arm.str) { speed -= 10; D.warnings.push(`${arm.name} needs Strength ${arm.str} — speed −10 ft`); }
  if (c.play.exhaustion) speed = Math.max(0, speed - 5 * c.play.exhaustion);
  D.speed = speed + fxBonus(c, "speed");
  D.darkvision = spc.darkvision || sp?.darkvision || 0;
  if (D.pools.runes && (c.pools.runes || []).slice(0, D.pools.runes.max).includes("Stone Rune")) D.darkvision = Math.max(D.darkvision, 120);
  xfAll(c).map(xfParse).forEach(x => { if (x.sp && /darkvision/i.test(x.name)) D.darkvision = Math.max(D.darkvision, SPECIES[x.sp]?.darkvision || 60); });
  D.size = c.species.size || (sp ? sp.size.split(" or ")[0] : "Medium");
  D.resist = [...(sp?.resist || []), ...(spc.resist || [])];
  if (sp?.resistFromChoice && c.species.choice) { const m = c.species.choice.match(/\((.*)\)/); if (m) D.resist.push(m[1]); }
  // subclass resistances, rest-choices (rune, land, allegiance...) and what can be changed on a rest
  D.restChoices = [];
  for (const k in D.subs) {
    const sub = D.subs[k], l = D.cls[k]; D.resist.push(...(sub.resist || []));
    for (const ch of sub.choices || []) {
      if (l < (ch.from || 3)) continue;
      const pick = subChoice(c, ch);
      if (pick && ch.resist?.[pick] && l >= (ch.resistFrom || 0)) D.resist.push(...ch.resist[pick]);
      D.restChoices.push({ cls: k, sub, ch, pick });
    }
  }
  D.resist = [...new Set(D.resist)];

  // spellcasting
  D.casters = []; let casterLevel = 0, nCasters = 0;
  for (const k in D.cls) {
    const cs = CLASSES[k].caster || D.subs[k]?.caster; if (!cs) continue;
    const l = D.cls[k];
    let maxLvl = 0;
    if (cs.type === "full") { maxLvl = SLOTS[l].length; casterLevel += l; nCasters++; }
    else if (cs.type === "half") { maxLvl = SLOTS[Math.ceil(l / 2)].length; casterLevel += Math.ceil(l / 2); nCasters++; }
    else if (cs.type === "third") { maxLvl = SLOTS[Math.floor(l / 3)]?.length || 0; casterLevel += Math.floor(l / 3); nCasters++; }
    else if (cs.type === "pact") maxLvl = at(CLASSES[k].pact.lvl, l);
    const ab = cs.ability;
    const extraC = (k === "cleric" && picked("divineOrder").includes("Thaumaturge")) || (k === "druid" && picked("primalOrder").includes("Magician")) ? 1 : 0;
    D.casters.push({ cls: k, name: CLASSES[k].name, list: cs.list || k, type: cs.type, ability: ab, level: l, maxLvl,
      cantrips: at(cs.cantrips, l) + extraC, prepared: at(cs.prepared, l), dc: 8 + D.pb + D.mod[ab], atk: D.pb + D.mod[ab] });
  }
  D.slots = casterLevel ? SLOTS[Math.min(casterLevel, 20)] : [];
  // Sorcerer variant: spell points instead of slots, one pool together with Sorcery Points (1 sorcery point = 1 spell point)
  D.spellPoints = null;
  if (c.spellPoints && D.cls.sorcerer && casterLevel) {
    const cl = Math.min(casterLevel, 20), sorc = D.cls.sorcerer >= 2 ? D.cls.sorcerer : 0;
    D.spellPoints = { base: SPELL_POINTS[cl], sorc, max: SPELL_POINTS[cl] + sorc, maxLvl: SLOTS[cl].length };
    D.slots = [];
  }
  if (D.cls.warlock) { const l = D.cls.warlock; D.pact = { n: at(CLASSES.warlock.pact.n, l), lvl: at(CLASSES.warlock.pact.lvl, l) }; }

  if (sp && sp.spellAbility) {
    const ab = c.species.spellAbil || ["cha", "wis", "int"].sort((a, b) => D.mod[b] - D.mod[a])[0];
    D.speciesCast = { name: sp.name, ability: ab, dc: 8 + D.pb + D.mod[ab], atk: D.pb + D.mod[ab], chosen: !!c.species.spellAbil };
  }
  // always-prepared spells
  D.alwaysSpells = [];
  for (const k in D.subs) {
    const sub = D.subs[k];
    for (const lv in sub.spells || {}) if (D.cls[k] >= +lv) sub.spells[lv].forEach(n => D.alwaysSpells.push({ name: n, cls: k, src: sub.name }));
    for (const ch of sub.choices || []) {
      const pick = subChoice(c, ch), bySp = pick && ch.spells?.[pick];
      if (bySp && D.cls[k] >= (ch.from || 3)) for (const lv in bySp) if (D.cls[k] >= +lv) bySp[lv].forEach(n => D.alwaysSpells.push({ name: n, cls: k, src: sub.name + " (" + pick + ")" }));
    }
    for (const lv in sub.freeCasts || {}) if (D.cls[k] >= +lv) sub.freeCasts[lv].forEach(n => D.alwaysSpells.push({ name: n, cls: k, src: sub.name }));
  }
  // always-prepared spells of an extra "… Spells" feature, by character level
  xfAll(c).map(xfParse).forEach(x => { const src = xfSource(x); if (!x.sub || !src?.spells || !/spells$/i.test(x.name)) return;
    for (const lv in src.spells) if (D.level >= +lv) src.spells[lv].forEach(n => { if (!D.alwaysSpells.some(s => s.name === n)) D.alwaysSpells.push({ name: n, cls: x.cls, src: src.name }); }); });
  const spSpells = { ...(sp?.spells || {}) }; for (const lv in spc.spells || {}) spSpells[lv] = [...(spSpells[lv] || []), ...spc.spells[lv]];
  for (const lv in spSpells) if (D.level >= +lv || (D.level === 0 && +lv === 1)) spSpells[lv].forEach(n => D.alwaysSpells.push({ name: n, cls: "species", src: sp.name + (c.species.choice ? " (" + c.species.choice + ")" : "") }));
  // spells an item can cast (own items: "Spell it can cast once per Long Rest")
  fxApply(c, D, "spells");
  (c.weapons || []).concat(c.items || []).forEach(it => { if (it.freeSpell && !D.alwaysSpells.some(x => norm(x.name) === norm(it.freeSpell))) D.alwaysSpells.push({ name: it.freeSpell, cls: "feat", src: it.name }); });
  // spells from feats (Magic Initiate, Fey Touched, Shadow Touched …)
  D.featSpells = []; D.featCasters = [];
  D.feats.forEach(f => { if (typeof FEAT_SPELLS === "undefined" || !FEAT_SPELLS[f.name]) return; const sp = FEAT_SPELLS[f.name];
    const ab = sp.castAbil ? (sp.castAbil.includes(f.picks?.castAbil) ? f.picks.castAbil : sp.castAbil.slice().sort((a, b) => D.mod[b] - D.mod[a])[0]) : (f.picks?.abil || f.abil); if (!ab || !D.mod[ab]?.toString) return;
    const name = f.name + (f.picks?.list ? " (" + f.picks.list + ")" : ""); if (!D.featCasters.some(x => x.name === name)) D.featCasters.push({ name, ability: ab, dc: 8 + D.pb + D.mod[ab], atk: D.pb + D.mod[ab] }); });
  if (typeof featSpellsFor === "function") D.feats.forEach(f => featSpellsFor(f, D).forEach(s => { D.featSpells.push({ ...s, src: f.name }); if (!D.alwaysSpells.some(x => norm(x.name) === norm(s.name))) D.alwaysSpells.push({ name: s.name, cls: "feat", src: f.name + (f.picks?.list ? " (" + f.picks.list + ")" : "") }); }));

  // resources
  D.resources = [];
  const pushRes = (r, l, src) => {
    const n = val(r.n, l, D); if (!n) return;
    if (r.key === "wildshape" && typeof BEASTS !== "undefined") r = { ...r, forms: picked("wildForms").slice(0, D.pools.wildForms?.max || 0) };
    D.resources.push({ key: r.key, name: r.name, max: n, reset: typeof r.reset === "function" ? r.reset(l) : r.reset, note: r.note || "", die: r.die ? r.die(l, D) : "", feature: r.feature, src, forms: r.forms });
  };
  for (const k in D.cls) {
    (CLASSES[k].resources || []).forEach(r => pushRes(r, D.cls[k], CLASSES[k].name));
    (D.subs[k]?.resources || []).forEach(r => pushRes(r, D.cls[k], D.subs[k].name));
    if (k === "fighter" && optBM(c, D)) CLASSES.fighter.subclasses.battlemaster.resources.forEach(r => pushRes({ ...r, reset: "SR", n: step({ 3: 2, 7: 3, 15: 4 }), die: () => "d6", note: "optional rule: fewer dice, d6" }, D.cls.fighter, "Fighter (optional rule)"));
  }
  (sp?.resources || []).forEach(r => pushRes(r, D.level, sp.name));
  // resources of features taken in Build → Extra features (counted with your character level)
  xfAll(c).map(xfParse).forEach(x => {
    const src = xfSource(x); if (!src) return;
    const list = (src.resources || []).filter(r => r.feature && norm(r.feature) === norm(x.name));
    const need = XF_RES[x.name]; if (need) list.push(...(CLASSES[need[0]].resources || []).filter(r => r.key === need[1]));
    list.forEach(r => { if (!D.resources.some(y => y.key === r.key)) pushRes(r, D.level, "Extra · " + (src.name || "")); });
  });
  D.feats.forEach(f => { const fd = FEATS[f.name]; if (fd?.res) pushRes({ key: "feat_" + norm(f.name), feature: f.name, ...fd.res }, D.level, f.name); });
  // Human Resourceful: Heroic Inspiration whenever you finish a Long Rest (set in lrFinish)
  const replaced = new Set(Object.entries(D.subs).filter(([k]) => D.cls[k] >= 3).flatMap(([, s]) => s.replaces || []));
  if (replaced.size) D.resources = D.resources.filter(r => !replaced.has(r.feature));
  if (D.spellPoints) D.resources = D.resources.filter(r => r.key !== "sorcery");
  // Rune Knight: each known rune can be invoked once per short rest (twice from fighter level 15)
  if (D.pools.runes) (c.pools.runes || []).slice(0, D.pools.runes.max).forEach(rn => D.resources.push({ key: "rune_" + norm(rn).replace(/ /g, "_"), name: rn, max: (D.cls.fighter || 0) >= 15 ? 2 : 1, reset: "SR", note: "invoke", die: "", feature: rn, src: "Rune Carver" }));   // they live in the spell point pool
  (c.custom || []).forEach((cf, i) => { if (+cf.uses > 0) D.resources.push({ key: "custom" + i, name: cf.name, max: +cf.uses, reset: cf.reset || "LR", feature: cf.name, src: "Custom" }); });

  // spells you can cast once per long rest without a slot -> one resource each (shared with the Spells tab)
  D.freeCast = {};
  if (D.resources.some(r => r.key === "smite")) D.freeCast["divine smite"] = "smite";
  if (D.resources.some(r => r.key === "favored")) D.freeCast["hunters mark"] = "favored";
  const addFree = (spell, src, feature) => { const n = norm(spell); if (D.freeCast[n]) return; const key = "free_" + n.replace(/ /g, "_"); D.freeCast[n] = key;
    D.resources.push({ key, name: spell + " (free cast)", max: 1, reset: "LR", feature: feature || spell, src, spell, note: "once without a slot" }); };
  for (const lv in spSpells) if (D.level >= +lv) spSpells[lv].forEach(n => { const si = spellInfo(n); if ((si ? si.level : KNOWN_CANTRIPS.has(norm(n)) ? 0 : 1) > 0) addFree(n, sp.name, n); });
  const FEAT_FREE = { "Fey Touched": "Misty Step", "Shadow Touched": "Invisibility", "Telepathic": "Detect Thoughts" };
  D.feats.forEach(f => { if (FEAT_FREE[f.name]) addFree(FEAT_FREE[f.name], f.name, f.name); });
  if (picked("invocations").includes("Gift of the Depths")) addFree("Water Breathing", "Gift of the Depths", "Gift of the Depths");
  for (const k in D.subs) for (const lv in D.subs[k].freeCasts || {}) if (D.cls[k] >= +lv) D.subs[k].freeCasts[lv].forEach(n => addFree(n, D.subs[k].name, n));
  for (const r of D.restChoices || []) if (r.pick && r.ch.free?.[r.pick]) r.ch.free[r.pick].forEach(n => addFree(n, r.sub.name + " (" + r.pick + ")", r.ch.label));
  (D.featSpells || []).forEach(s => { if (s.free) { const si = spellInfo(s.name); if (!si || si.level > 0) addFree(s.name, s.src, s.src); } });
  (c.weapons || []).concat(c.items || []).forEach(it => { if (it.freeSpell) addFree(it.freeSpell, it.name, it.name); });
  fxApply(c, D, "resources");
  // spells you can cast only x times per Long Rest (house-rule variants, own spells with a limit)
  D.spellUses = {};
  { const seen = new Set();
    c.spells.map(s => ({ name: s.name, cls: s.cls })).concat(D.alwaysSpells.map(s => ({ name: s.name, cls: s.cls }))).forEach(({ name, cls }) => {
      const si = spellInfo(name), k = norm(name); if (!si?.limit || seen.has(k)) return; seen.add(k);
      const cs = D.casters.find(x => x.cls === cls), ab = cs?.ability || (D.casters[0]?.ability) || "wis";
      const max = si.limit === "mod" ? Math.max(1, D.mod[ab]) : Math.max(1, +si.limit || 1), key = "splim_" + k.replace(/[^a-z0-9]+/g, "_");
      D.resources.push({ key, name: name + " — casts", max, reset: "LR", feature: name, note: si.limit === "mod" ? ABILITY_NAMES[ab] + " modifier per Long Rest" : "per Long Rest" });
      D.spellUses[k] = { key, max, label: "Casts left", spend: true }; }); }
  if (typeof gsResources === "function") gsResources(c, D);
  // Circle of the Stars — Star Map: Guiding Bolt without a slot, Wisdom modifier times per Long Rest
  if (c.subclasses.druid === "stars" && (D.cls.druid || 0) >= 3 && !D.resources.some(r => r.key === "starmap")) {
    D.resources.push({ key: "starmap", name: "Guiding Bolt (Star Map)", max: Math.max(1, D.mod.wis), reset: "LR", feature: "Star Map", spell: "Guiding Bolt", note: "cast without a spell slot" });
    D.freeCast[norm("Guiding Bolt")] = "starmap"; }
  // Spellfire Spark: Sacred Flame as a Bonus Action, PB times per Long Rest
  if (D.feats.some(f => f.name === "Spellfire Spark")) D.spellUses[norm("Sacred Flame")] = { key: (D.resources.find(r => r.name === "Spellfire Flame") || {}).key || "feat_spellfire spark", max: D.pb, label: "As a Bonus Action (Spellfire Spark)" };
  // own weapons with limited extra damage (e.g. poison dagger: +1d4 poison, 3× per Long Rest)
  (c.weapons || []).forEach(w => { const u = +w.cond?.uses; if (!u || !w.cond.dice) return; const key = wpnCondKey(w); if (D.resources.some(r => r.key === key)) return;
    D.resources.push({ key, name: w.name + ": +" + w.cond.dice, max: u, reset: "LR", feature: w.name, src: w.name, note: w.cond.note ? "when " + w.cond.note : "" }); });
  (c.freeCasts || []).forEach(n => addFree(n, "Added by you", n));
  // resources you added to a feature yourself
  for (const fk in c.featRes || {}) (c.featRes[fk] || []).forEach((r, i) => D.resources.push({ key: "fr_" + norm(fk).replace(/ /g, "_") + "_" + i, name: r.name || "Resource", max: +r.uses || 0, reset: r.reset || "LR", feature: r.feature || "", src: "Added by you", featKey: fk, idx: i, manual: true }));
  // your own "uses" overrides
  D.resources.forEach(r => { r.note = r.note || ""; r.die = r.die || ""; r.baseMax = r.max; const o = (c.resMax || {})[r.key]; if (o !== undefined && o !== null && o !== "") { r.max = +o; r.overridden = true; } });
  D.allResources = D.resources; D.resources = D.resources.filter(r => r.max > 0);

  // attacks
  D.attacks = c.weapons.map(w => {
    const base = WEAPONS.find(x => x.name === w.base) || { name: w.base || w.name, cat: "simple", dmg: w.dmg || "1d4", type: "", props: "", mastery: "" };
    const props = base.props.toLowerCase();
    const ranged = base.cat.endsWith("R");
    const monkWeapon = D.cls.monk && (base.cat === "unarmed" || base.cat.startsWith("simple") || (base.cat.startsWith("martial") && props.includes("light")));
    let ab = w.abil && w.abil !== "auto" ? w.abil : ranged ? "dex" : props.includes("finesse") || monkWeapon ? (D.mod.dex > D.mod.str ? "dex" : "str") : "str";
    if ((!w.abil || w.abil === "auto") && D.subs.artificer?.battleReady && (+w.magic || 0) > 0 && D.mod.int > D.mod[ab]) ab = "int";   // Battle Ready
    const isMartial = base.cat.startsWith("martial");
    let proficient = base.cat === "unarmed" || (base.cat.startsWith("simple") && wT.has("simple")) || (isMartial && (wT.has("martial") || (wT.has("martialFL") && /finesse|light/.test(props)) || (wT.has("martialL") && props.includes("light")) || (wT.has("martialRanged") && base.cat === "martialR")));
    if (w.prof === true) proficient = true; if (w.prof === false) proficient = false;
    const magic = +w.magic || 0;
    let hit = D.mod[ab] + (proficient ? D.pb : 0) + magic + (ranged && styles.includes("Archery") ? 2 : 0);
    let dice = base.dmg;
    const hasFeat = n => styles.includes(n) || D.feats.some(f => f.name === n);
    const featDmg = [];   // shown next to the damage: where extra numbers come from
    if (base.cat === "unarmed" && D.cls.monk) dice = "1d" + at(step({ 1: 6, 5: 8, 11: 10, 17: 12 }), D.cls.monk);
    else if (base.cat === "unarmed" && hasFeat("Unarmed Fighting")) { dice = !c.shield && c.weapons.every(x => (WEAPONS.find(y => y.name === x.base)?.cat || "unarmed") === "unarmed") ? "1d8" : "1d6"; featDmg.push("Unarmed Fighting"); }
    else if (base.cat === "unarmed" && hasFeat("Tavern Brawler")) { dice = "1d4"; featDmg.push("Tavern Brawler"); }
    // Dueling: +2 damage with a melee weapon in one hand (not two-handed)
    const duel = !ranged && !props.includes("two-handed") && base.cat !== "unarmed" && hasFeat("Dueling") ? 2 : 0; if (duel) featDmg.push("Dueling +2");
    // off-hand (second weapon): no ability modifier on damage unless it is negative — Two-Weapon Fighting adds it back
    const off = !!w.offhand && !hasFeat("Two-Weapon Fighting"); if (w.offhand) featDmg.push(off ? "Off-hand: no " + ABBR[ab] + " on damage" : "Off-hand + Two-Weapon Fighting");
    const dmod = (off ? Math.min(0, D.mod[ab]) : D.mod[ab]) + magic + duel;
    const dmg = (dice === "1" && base.cat === "unarmed" && !D.cls.monk && !off) ? `${Math.max(1, 1 + D.mod.str)} ${base.type}` : `${dice}${dmod ? sgn(dmod) : ""} ${base.type}`;
    const mastery = picked("mastery").some(m => m.startsWith(base.name + " (")) ? base.mastery : "";
    const exDice = (w.extra || "").match(/\d*d\d+(\s*[+-]\s*\d+)?/);
    const dmgFormula = ((dice === "1" && base.cat === "unarmed" && !D.cls.monk && !off) ? String(Math.max(1, 1 + D.mod.str)) : `${dice}${dmod ? sgn(dmod) : ""}`) + (exDice ? "+" + exDice[0].replace(/\s+/g, "") : "");
    const dtype = dtKey(base.type), exType = dtFrom(w.extra) || dtype;
    const parts = [{ f: (dice === "1" && base.cat === "unarmed" && !D.cls.monk && !off) ? String(Math.max(1, 1 + D.mod.str)) : `${dice}${dmod ? sgn(dmod) : ""}`, type: dtype }];
    if (exDice) parts.push({ f: exDice[0].replace(/\s+/g, ""), type: exType });
    const gwf = !ranged && (props.includes("two-handed") || (props.includes("versatile") && !c.shield)) && (styles.includes("Great Weapon Fighting") || D.feats.some(f => f.name === "Great Weapon Fighting"));
    if (props.includes("heavy") && hasFeat("Great Weapon Master")) featDmg.push("GWM +" + D.pb);
    return { kind: "weapon", parts, dtype, ranged, heavy: props.includes("heavy"), thrown: props.includes("thrown"), featDmg, gwf, cond: w.cond || null, condKey: +w.cond?.uses ? wpnCondKey(w) : "", freeSpell: w.freeSpell || "", mag: /firearm/i.test(typeof ammoKindFor === "function" ? ammoKindFor(base.name) : "") && props.includes("ammunition") ? (+w.mag || GUN_MAG[base.name] || 1) : 0, ammoKind: props.includes("ammunition") && typeof ammoKindFor === "function" ? ammoKindFor(base.name) : "", dmgFormula, name: w.name || base.name, mastery, ab, abMod: D.mod[ab], baseProps: base.props, props: [base.props, mastery && "Mastery: " + mastery].filter(Boolean).join("; "), hit, dmg: dmg + (w.extra ? " + " + w.extra : ""), formula: `d20+${ABBR[ab]}${proficient ? "+Prof" : ""}${magic ? "+" + magic : ""}`, dformula: `${dice}+${ABBR[ab]}`, notes: [w.notes, w.custom ? w.note : "", w.cond?.dice ? "+" + w.cond.dice + (w.cond.note ? " when " + w.cond.note : "") : "", w.freeSpell ? w.freeSpell + " 1×/Long Rest" : ""].filter(Boolean).join(" · ") };
  });

  { const ab = fxBonus(c, "attack"); if (ab) D.attacks.forEach(a => { a.hit += ab; a.formula += " +" + ab + " item"; });
    const sb = fxBonus(c, "spellatk"); if (sb) [...D.casters, D.speciesCast, ...(D.featCasters || [])].filter(Boolean).forEach(x => { x.dc += sb; x.atk += sb; }); }
  // spell attacks you added in the Attacks card
  const cTier = 1 + (D.level >= 5) + (D.level >= 11) + (D.level >= 17);
  D.spellAttacks = (c.spellAttacks || []).map(sa => {
    const cs = D.casters.find(x => x.cls === sa.caster) || (sa.caster === "species" && D.speciesCast) || D.casters[0] || D.speciesCast || { atk: D.pb, dc: 8 + D.pb, ability: "int" };
    const parts = (sa.parts || []).filter(p => p.f).map((p, i) => {
      let f = p.f;
      if (i === 0 && sa.cantrip && !/eldritch blast/i.test(sa.spell)) f = f.replace(/^(\d*)d(\d+)/, (m, n, s) => (+(n || 1) * cTier) + "d" + s);
      if (i === 0 && sa.addMod) f += sgn(D.mod[cs.ability]);
      return { f, type: dtKey(p.type) };
    });
    const beams = /eldritch blast/i.test(sa.spell) ? cTier : 0;
    return { kind: "spell", name: sa.name || sa.spell, spell: sa.spell, mode: sa.mode, save: sa.save, hit: cs.atk + (+sa.hitBonus || 0), dc: cs.dc + (+sa.hitBonus || 0), ability: cs.ability, parts,
      note: [beams > 1 ? beams + " beams — roll each beam separately" : "", sa.note || ""].filter(Boolean).join(" · ") };
  });

  if (typeof applyBuffsSelf === "function") applyBuffsSelf(c, D);
  D.features = collectFeatures(c, D);
  if (typeof bookMigrate === "function") bookMigrate(c, D);
  D.summary = summary(c, D);
  // "free cast" ticks you set yourself only count while the character still has that spell
  { const known = new Set(c.spells.map(s => norm(s.name)).concat(D.alwaysSpells.map(s => norm(s.name))));
    D.resources = D.resources.filter(r => { if (r.src !== "Added by you" || known.has(norm(r.spell || ""))) return true; delete D.freeCast[norm(r.spell || "")]; return false; }); }
  return D;
}

function summary(c, D) {
  const cls = Object.keys(D.cls).map(k => CLASSES[k].name + (D.subs[k] ? " (" + D.subs[k].name + ")" : "") + (Object.keys(D.cls).length > 1 ? " " + D.cls[k] : "")).join(" / ");
  return [D.species?.name, cls, D.level ? "Level " + D.level : "Level 0"].filter(Boolean).join(" · ");
}
function classLine(D) {
  return Object.keys(D.cls).map(k => CLASSES[k].name + (D.subs[k] ? " (" + D.subs[k].name + ")" : "") + (Object.keys(D.cls).length > 1 ? " " + D.cls[k] : "")).join(" / ") || "—";
}

// ---------- option descriptions (invocations, metamagic, maneuvers, fighting styles…) ----------
function optionText(pk, o) {
  if (pk === "wildForms" && typeof beastSummary === "function") return beastSummary(o);
  if (pk === "plans") { const m = typeof MAGIC_ITEMS !== "undefined" && MAGIC_ITEMS[o];
    return m ? `${m.r}\n\n${m.t}\n\n${m.own ? "(Short summary — this item is not in the free SRD; see the book for the full text.)" : "(Text: SRD 5.2.1, CC-BY-4.0)"}` : "Not in the free SRD and no summary bundled yet — see the book."; }
  const name = String(o).replace(/\s*\((Slow|Nick|Push|Sap|Topple|Vex|Graze|Cleave)\)$/, "");
  const prefer = { invocations: ["warlock:main", "warlock:eldritch-invocations", "warlock:invocations"], metamagic: ["sorcerer:main", "sorcerer:metamagic"],
    maneuvers: [subclassSlug("fighter", "battlemaster"), "fighter:battle-master", "fighter:maneuvers"], divineOrder: ["cleric:main"], primalOrder: ["druid:main"], armorModel: [subclassSlug("artificer", "armorer")], fightingStyle: [] }[pk] || [];
  if (pk === "fightingStyle") { const s = (S.idx.pages.feat || []).find(p => p.n === norm(name)); if (s) return pageText(s.slug); }
  if (pk === "mastery") { const s = (S.idx.pages.mastery || []).find(p => p.n === norm(name)); if (s) return pageText(s.slug); }
  for (const cat of ["invocation", "eldritch-invocation", "metamagic", "maneuver", ...(pk === "plans" ? ["magic-item", "item", "magic-items", "wondrous-item"] : [])]) { const s = (S.idx.pages[cat] || []).find(p => p.n === norm(name)); if (s) return pageText(s.slug); }
  // exact heading match only, preferring the right class pages
  const keys = headingKeys(name);
  for (const k of keys) { const arr = S.idx.sec[k]; if (!arr) continue; for (const sl of prefer) { const h = arr.find(a => a.slug === sl); if (h) return stripSource(h.text); } }
  for (const k of keys) { const arr = S.idx.sec[k]; if (!arr) continue; const h = arr.find(a => a.cat !== "spell" && a.cat !== "feat") || arr.find(a => a.cat !== "spell"); if (h) return stripSource(h.text); }
  return (typeof OPTION_DESC !== "undefined" && OPTION_DESC[name]) || "";
}

// ---------- features ----------
const ACTIVE_RX = /\b(bonus action|reaction|magic action|as an action|take the [a-z]+ action|you can expend|expend|once per|uses? of this|regain all expended|short or long rest)\b/i;
const DEFAULT_HIDDEN = new Set(["Spellcasting", "Pact Magic", "Ability Score Improvement"]);
function collectFeatures(c, D) {
  const F = []; const seen = new Set();
  const add = (key, name, src, text, extra = {}) => {
    if (seen.has(key)) { const f = F.find(x => x.key === key); if (f && extra.note) f.note = extra.note; return; }
    seen.add(key);
    const meta = c.featureMeta[key] || {};
    const res = D.resources.find(r => r.feature && norm(r.feature) === norm(extra.base || name));
    const t = meta.text ?? text ?? "";
    const active = meta.active ?? (!!res || ACTIVE_RX.test(t) || /^channel divinity/i.test(name));
    F.push({ key, name, src, text: t, edited: meta.text != null, active, hidden: meta.hidden ?? DEFAULT_HIDDEN.has(name), res, ...extra });
  };
  // species
  const sp = D.species;
  if (sp) {
    const slug = speciesSlug(sp);
    for (const lv in sp.traits) for (const t of sp.traits[lv]) {
      if (D.level < +lv && D.level > 0) continue;
      let name = t; if (sp.choice && sp.choice.label === t && c.species.choice) name = t + ": " + c.species.choice;
      add("sp:" + t, name, sp.name, lookup(t, slug ? [slug] : []), { cat: "species", base: t });
    }
  }
  // feats
  D.feats.forEach((f, i) => {
    let nm = f.name; if (f.picks?.list) nm += " (" + f.picks.list + ")"; if (f.picks?.type) nm += " (" + f.picks.type + ")";
    add("feat:" + norm(f.name) + ":" + i, nm, f.src, featDesc(f.name), { cat: "feat" });
  });
  // classes
  for (const k in D.cls) {
    const C = CLASSES[k], l = D.cls[k], slug = classSlug(k);
    const sub = D.subs[k]; const sslug = sub ? subclassSlug(k, c.subclasses[k]) : null;
    for (let lv = 1; lv <= l; lv++) {
      for (const name of C.features[lv] || []) {
        if (name === "@asi" || name === "@boon" || name === "@sub") continue;
        if (sub?.replaces?.includes(name) && l >= 3) continue;
        let note = C.notes?.[name] ? C.notes[name](l, D) : "";
        if (name === "Weapon Mastery" && D.pools.mastery) note = (c.pools.mastery || []).slice(0, D.pools.mastery.max).join(", ");
        add(k + ":" + name, name, C.name + " " + lv, lookup(name, [slug].filter(Boolean)), { note, cat: "class" });
      }
      if (sub) for (const name of sub.features[lv] || []) {
        const note = sub.notes?.[name] ? sub.notes[name](l, D) : "";
        add(k + ":" + c.subclasses[k] + ":" + name, name, sub.name + " " + lv, lookup(name, [sslug, slug].filter(Boolean), subDesc(k, c.subclasses[k], name)), { note, cat: "subclass" });
      }
      if (k === "fighter" && optBM(c, D)) { const BM = CLASSES.fighter.subclasses.battlemaster; for (const name of (BM.features[lv] || []).filter(n => OPT_BM_FEATS.includes(n)))
        add("fighter:optbm:" + name, name, "Fighter " + lv + " · optional rule", lookup(name, [subclassSlug("fighter", "battlemaster"), slug].filter(Boolean), subDesc("fighter", "battlemaster", name)), { cat: "class" }); }
      if (sub) for (const ch of sub.choices || []) if ((ch.from || 3) === lv) {
        const pick = subChoice(c, ch);
        add(k + ":" + c.subclasses[k] + ":choice:" + ch.key, ch.label + ": " + (pick || "— not chosen —"), sub.name + " " + lv, pick ? choiceText(ch, pick) : "Pick one in the Long Rest window (🌙) or when you level up.", { note: ch.reset === "LR" ? "change on Long Rest" : ch.reset === "SR" ? "pick on each rest" : "", cat: "subclass" });
      }
    }
  }
  // pool picks (fighting styles, invocations, metamagic, maneuvers, orders)
  const poolSlugs = { invocations: ["warlock:main"], metamagic: ["sorcerer:main"], maneuvers: [subclassSlug("fighter", "battlemaster")], divineOrder: ["cleric:main"], primalOrder: ["druid:main"] };
  for (const pk of ["fightingStyle", "invocations", "metamagic", "maneuvers", "runes", "divineOrder", "primalOrder", "armorModel", "plans"]) {
    const p = D.pools[pk]; if (!p) continue;
    (c.pools[pk] || []).slice(0, p.max).forEach((o, i) => {
      if (pk === "plans" && Array.isArray(c.replicated) && !c.replicated.includes(o)) return;   // only items you made after the last Long Rest
      const text = optionText(pk, o);
      const ch = (c.optChoices || {})[pk + "|" + o] || {};
      const extra = ch.feat?.name || ch.cantrip || ch.text || "";
      add("pool:" + pk + ":" + o + ":" + i, o + (extra ? " → " + extra : ""), pk === "plans" && Array.isArray(c.replicated) ? "Replicated item" : POOLS[pk].label, text, { cat: "option", base: o });
    });
  }
  // features taken from other classes (Build → Extra features)
  xfAll(c).forEach(k => { const x = xfParse(k), src = xfSource(x); if (!src) return;
    add("extra:" + k, x.name, (xfItemSrc(c, k) && !(c.extraFeats || []).includes(k) ? "Item: " + xfItemSrc(c, k) + " · " : "Extra · ") + src.name, x.sp ? xfSpText(x.sp, x.name) : xfText(x.cls, x.sub, x.name), { cat: "extra", base: x.name }); });
  // custom
  (c.custom || []).forEach((cf, i) => add("custom:" + i, cf.name || "Custom feature", "Custom", cf.text, { cat: "custom", customIdx: i }));
  return F;
}
