"use strict";
/* ============ Wild Shape: known Beast forms (Build) and turning into one (play sheet) ============
   2024 rules: max CR 1/4 (level 2), 1/2 (level 4), 1 (level 8, Fly Speed allowed); known forms 4 / 6 / 8.
   Circle of the Moon: max CR = Druid level ÷ 3 (min 1), AC at least 13 + Wis, Temp HP = 3 × Druid level (else = Druid level).
   While shape-shifted: AC, Speed, Str/Dex/Con and attacks come from the beast; you keep your HP, Int/Wis/Cha, proficiencies and features. */
// own beasts (copied and edited) live on the character, so they export and sync with it
const getBeast = (name, c) => ((c || (typeof target === "function" ? target() : S.char))?.ownBeasts || {})[name] || BEASTS[name];
const allBeastNames = c => Object.keys(BEASTS).concat(Object.keys((c || target())?.ownBeasts || {}).filter(n => !BEASTS[n]));
const isMoon = D => !!(D.subs?.druid && /moon/i.test(D.subs.druid.name));
function wsMaxCR(D) { const l = D.cls.druid || 0; return isMoon(D) ? Math.max(1, Math.floor(l / 3)) : l >= 8 ? 1 : l >= 4 ? 0.5 : 0.25; }
const crText = cr => cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr);
function beastOk(name, D) { const B = getBeast(name, D.c); if (!B) return false; return B.cr <= wsMaxCR(D) && (!B.speed.fly || (D.cls.druid || 0) >= 8); }
function beastSpeed(B) { return Object.entries(B.speed).map(([k, v]) => (k === "walk" ? "" : k + " ") + v.replace(/\.$/, "")).join(", "); }
function beastSummary(name) {
  const B = getBeast(name); if (!B) return "";
  const m = v => (v >= 10 ? "+" : "") + Math.floor((v - 10) / 2);
  return [`CR ${crText(B.cr)} · ${B.size} Beast · AC ${B.ac} · HP ${B.hp} · Speed ${beastSpeed(B)}`,
    `Str ${B.str} (${m(B.str)}) · Dex ${B.dex} (${m(B.dex)}) · Con ${B.con} (${m(B.con)})`,
    Object.keys(B.skills).length ? "Skills: " + Object.entries(B.skills).map(([k, v]) => k + " +" + v).join(", ") : "",
    Object.entries(B.senses).filter(([k]) => k !== "passive_perception").map(([k, v]) => k[0].toUpperCase() + k.slice(1) + " " + v).join(", "),
    ...B.traits.map(([n, d]) => n + ". " + d), ...B.actions.map(a => a.n + ". " + (a.d || (a.hit != null ? `Attack +${a.hit}` + (a.dmg ? ", " + a.dmg.map(x => x.join(" ")).join(" + ") : "") : ""))), B.own ? "(Your own beast)" : "(Stat block: SRD 5.2.1, CC-BY-4.0)"].filter(Boolean).join("\n");
}
// Build: the known forms are a pool, grouped by CR and limited to what you may pick
POOLS.wildForms = { label: "Wild Shape — known Beast forms", options: () => allBeastNames(),
  filter: (o, D) => beastOk(o, D), group: o => "CR " + crText(getBeast(o)?.cr ?? 0), sort: (a, b) => ((getBeast(a)?.cr ?? 0) - (getBeast(b)?.cr ?? 0)) || a.localeCompare(b),
  hint: o => getBeast(o)?.own ? "★ own" : "",
  extra: o => { const sh = beastImgShared(o); return `<div class="row" style="margin-top:6px;align-items:center">${sh ? `<img src="${sh}" style="width:40px;height:54px;object-fit:cover;border-radius:6px">` : ""}<button class="small ghost" data-act="beastShared" data-n="${esc(o)}">🖼 ${sh ? "Change" : "Add"} shared picture</button>${sh ? `<a href="#" class="small" data-act="beastSharedDel" data-n="${esc(o)}">remove</a>` : ""}<span class="small muted">used by all your druids</span></div>` + `<div class="row" style="margin-top:6px"><button class="small ghost" data-act="beastCopy" data-n="${esc(o)}">⧉ Copy &amp; edit as my own beast</button>${getBeast(o)?.own ? `<button class="small ghost" data-act="beastEdit" data-n="${esc(o)}">✎ Edit</button>` : ""}</div>`; },
  footer: () => `<div class="row" style="margin-top:8px"><button class="small" data-act="beastNew">＋ New own beast</button><span class="small muted">Or open a beast's details and tap ⧉ to copy and change it.</span></div>` };
CLASSES.druid.pools = { ...(CLASSES.druid.pools || {}), wildForms: step({ 2: 4, 4: 6, 8: 8 }) };

// play sheet: the buff that holds the form
BUFFS["Wild Shape"] = { min: 120, feature: true, icon: "🐾", fx: { wildShape: true }, label: "up to half your Druid level in hours",
  noteFn: b => { const B = getBeast(b.mode, S.char); if (!B) return ""; return `You are a ${b.mode}: AC, Speed (${beastSpeed(B)}), Str/Dex/Con and attacks from its stat block — you keep your HP, Int/Wis/Cha and proficiencies.` + (B.traits.length ? " Traits: " + B.traits.map(t => t[0]).join(", ") + "." : "") + (B.senses.darkvision ? " Darkvision " + B.senses.darkvision.replace(/\.$/, "") + "." : ""); } };
// a beast attack → an attack row: damage that always applies goes into the damage; conditional extra damage
// ("If … moved 20+ feet straight …, the target takes an extra 3 (1d6)") becomes an optional rider with its condition as note
function beastAttack(a, D) {
  const d = a.d || "", dm = a.dmg || [["1", ""]], parts = [{ f: dm[0][0], type: dm[0][1] }], riders = [];
  const reach = (d.match(/^(Melee|Ranged)(?: or Ranged)? Attack Roll:[^,]*,\s*([^.]*?)\.\s*Hit/i) || [])[2] || "";
  const sentences = d.replace(/^.*?Hit:\s*/, "").split(/(?<=\.)\s+/);
  dm.slice(1).forEach(([f, t]) => {
    const dice = f.replace(/\s/g, ""), s = sentences.find(x => x.replace(/\s/g, "").includes("(" + dice + ")")) || "";
    if (/^If |extra/i.test(s) && !/\bor \d+ \(/i.test(s)) riders.push({ name: "Extra damage", n: +(dice.match(/^(\d+)d/) || [, 1])[1], s: +(dice.match(/d(\d+)/) || [, 6])[1], type: t, note: s.replace(/,?\s*the target takes an extra.*$/i, "").replace(/^If /i, "if ") });
    else if (/\bor \d+ \(/i.test(s)) { /* alternative damage ("… or 6 (1d8 + 2) … if Bloodied") → note only */ }
    else parts.push({ f: dice, type: t });
  });
  const rest = sentences.filter(x => !/^\d+ \(/.test(x) && !riders.some(r => x.startsWith(r.note.replace(/^if /, "If ")))).join(" ").replace(/^\d+ \([^)]*\) \w+ damage[^.]*\.\s*/, "");
  const alt = sentences.find(x => /\bor \d+ \(/i.test(x));
  return { kind: "weapon", name: a.n, hit: a.hit, parts, dtype: dm[0][1], ranged: !!a.ranged, heavy: false, featDmg: [], baseProps: [reach, alt ? "or " + alt.replace(/^.*?\bor /, "") : ""].filter(Boolean).join(" · "),
    props: "", notes: rest && !alt ? rest.slice(0, 200) : "", mastery: "", ab: "str", abMod: D.mod.str, wild: true, wildRiders: riders };
}
// Traits card while shape-shifted: the beast's traits, Multiattack and other actions
function wildTraitsCard(D) {
  const W = D.wildShape; if (!W) return "";
  const B = W.B, multi = B.actions.find(a => /^multiattack/i.test(a.n)), other = B.actions.filter(a => a.hit == null && !/^multiattack/i.test(a.n));
  const items = [...(multi ? [["Multiattack", multi.d]] : []), ...B.traits, ...other.map(a => [a.n, a.d])];
  if (!items.length) return "";
  return `<div class="card"><h3>Traits <span class="small muted" style="text-transform:none;font-weight:400">(${esc(W.name)})</span></h3>${items.map(([n, t]) => `<div class="feat"><div class="h" style="cursor:default"><b>${esc(n)}</b></div><div class="body"><div class="desc small">${diceLinks(para(t), n)}</div></div></div>`).join("")}</div>`;
}
function applyWildShape(c, D, b, mark) {
  const B = getBeast(b.mode, c); if (!B) return;
  D.wildShape = { name: b.mode, B };
  // AC (Moon: at least 13 + Wis)
  const ac = isMoon(D) ? Math.max(B.ac, 13 + D.mod.wis) : B.ac; if (ac !== D.ac) { D.ac = ac; mark("ac", "Wild Shape"); }
  D.speed = parseInt(B.speed.walk) || 0; D.speedText = beastSpeed(B); mark("speed", "Wild Shape");
  // Str / Dex / Con from the beast; saves and skills follow (beast's skill bonus if higher)
  const oldDex = D.mod.dex;
  for (const a of ["str", "dex", "con"]) { D.score[a] = B[a]; D.mod[a] = Math.floor((B[a] - 10) / 2); D.save[a] = D.mod[a] + (D.saveProf.has(a) ? D.pb : 0); }
  for (const s of ALL_SKILLS) { const k = D.skill[s]; if (!k) continue;
    if (["str", "dex", "con"].includes(k.a)) k.v = D.mod[k.a] + (k.e ? 2 * D.pb : k.p ? D.pb : 0) + (k.bonus || []).reduce((t, x) => t + (parseInt(x) || 0), 0);
    if ((B.skills || {})[s] != null && B.skills[s] > k.v) k.v = B.skills[s]; }
  D.init += D.mod.dex - oldDex;
  if (D.passive) D.passive.perception = 10 + D.skill.Perception.v;
  // attacks: the beast's
  D.attacks = B.actions.filter(a => a.hit != null).map(a => beastAttack(a, D));
  mark("hit", "Wild Shape");
}

// ---------- own beasts: copy an official one and change it ----------
const CR_OPTS = [0, 0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6];
function beastEditOpen(name, copy) {
  const src = name ? getBeast(name) : null;
  const d = src ? JSON.parse(JSON.stringify(src)) : { cr: 0.25, size: "Medium", ac: 12, hp: 10, speed: { walk: "30 ft." }, str: 12, dex: 12, con: 12, int: 3, wis: 12, cha: 6, skills: {}, senses: {}, traits: [], actions: [{ n: "Bite", hit: 4, dmg: [["1d6+2", "piercing"]], d: "" }] };
  d.name = copy || !src ? (src ? name + " (own)" : "") : name;
  openModal({ type: "beastEdit", d, orig: copy ? "" : (src?.own ? name : ""), copyOf: copy ? name : "" });
}
function mBeastEdit() {
  const d = S.modal.d, sp = d.speed || {}, f = (id, l, v, t = "text", cls = "") => `<label class="${cls}">${l}<input id="be_${id}" type="${t}" value="${esc(v ?? "")}"></label>`;
  const img = S.modal.img ?? beastImg(S.modal.orig || d.name);
  return `<h2>${S.modal.copyOf ? "Copy of " + esc(S.modal.copyOf) : S.modal.orig ? "Edit own beast" : "New beast"}</h2>
    <div class="spform">${f("name", "Name", d.name, "text", "full")}
      <label>Challenge rating<select id="be_cr">${CR_OPTS.map(x => `<option value="${x}" ${+d.cr === x ? "selected" : ""}>${crText(x)}</option>`).join("")}</select></label>
      <label>Size<select id="be_size">${["Tiny", "Small", "Medium", "Large", "Huge"].map(x => `<option ${d.size === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
      ${f("ac", "Armor Class", d.ac, "number")}${f("hp", "Hit Points", d.hp, "number")}
      ${["walk", "climb", "swim", "fly", "burrow"].map(k => f("sp_" + k, "Speed " + (k === "walk" ? "(walk)" : k), (sp[k] || "").replace(/ ?ft\.?$/, ""), "number")).join("")}
      ${["str", "dex", "con", "int", "wis", "cha"].map(a => f(a, ABILITY_NAMES[a], d[a], "number")).join("")}
      ${f("skills", "Skills (e.g. Perception +5, Stealth +4)", Object.entries(d.skills || {}).map(([k, v]) => k + " +" + v).join(", "), "text", "full")}
      ${f("senses", "Senses (e.g. darkvision 60 ft)", Object.entries(d.senses || {}).filter(([k]) => k !== "passive_perception").map(([k, v]) => k + " " + v).join(", "), "text", "full")}
    </div>
    <label style="display:block;margin-top:10px">Traits <span class="small muted">(one per paragraph: “Name. What it does”)</span><textarea id="be_traits" style="min-height:90px">${esc((d.traits || []).map(t => t[0] + ". " + t[1]).join("\n\n"))}</textarea></label>
    <p class="small" style="margin:10px 0 4px"><b>Attacks</b> <span class="muted">— damage like “1d6+2 piercing”, add more with “+ 1d4 poison”</span></p>
    ${(d.actions || []).map((a, i) => `<div class="row beact"><input class="be_an" data-i="${i}" value="${esc(a.n)}" placeholder="Name" style="flex:1"><input class="be_ah" data-i="${i}" type="number" value="${a.hit ?? ""}" placeholder="+hit" style="width:64px">
      <input class="be_ad" data-i="${i}" value="${esc((a.dmg || []).map(x => x.join(" ")).join(" + "))}" placeholder="1d6+2 piercing" style="flex:1"><button class="small ghost" data-act="beActDel" data-i="${i}">✕</button>
      <input class="be_ax" data-i="${i}" value="${esc(a.d || "")}" placeholder="What else happens on a hit (optional)" style="flex-basis:100%"></div>`).join("")}
    <button class="small ghost" data-act="beActAdd">＋ Attack</button>
    <div class="row" style="margin-top:12px">${img ? `<img src="${img}" style="width:56px;height:76px;object-fit:cover;border-radius:8px">` : ""}<button class="small ghost" data-act="beImg">🖼 ${img ? "Change" : "Add"} picture</button><span class="small muted">shown while you are in this form</span></div>
    <div class="foot">${S.modal.orig ? `<button class="ghost" data-act="beDel">🗑 Delete</button>` : ""}<button class="ghost" data-act="modalClose">Cancel</button><button data-act="beSave">Save beast</button></div>`;
}
function readBeastForm() {
  const d = S.modal.d, v = id => document.getElementById("be_" + id)?.value ?? "";
  if (!document.getElementById("be_name")) return d;
  d.name = v("name").trim(); d.cr = +v("cr"); d.size = v("size"); d.ac = +v("ac") || 10; d.hp = +v("hp") || 1;
  d.speed = {}; ["walk", "climb", "swim", "fly", "burrow"].forEach(k => { const x = +v("sp_" + k); if (x) d.speed[k] = x + " ft."; }); if (!d.speed.walk) d.speed.walk = "0 ft.";
  ["str", "dex", "con", "int", "wis", "cha"].forEach(a => d[a] = +v(a) || 10);
  d.skills = {}; v("skills").split(",").forEach(p => { const m = p.trim().match(/^([A-Za-z ]+?)\s*\+?\s*(-?\d+)$/); if (m) { const n = ALL_SKILLS.find(s => s.toLowerCase() === m[1].trim().toLowerCase()); if (n) d.skills[n] = +m[2]; } });
  d.senses = {}; v("senses").split(",").forEach(p => { const m = p.trim().match(/^([a-z]+)\s+(.+)$/i); if (m) d.senses[m[1].toLowerCase()] = m[2]; });
  d.traits = v("traits").split(/\n\s*\n|\n(?=[A-Z][^.\n]{0,40}\.\s)/).map(t => t.trim()).filter(Boolean).map(t => { const m = t.match(/^([^.]{1,50})\.\s*([\s\S]*)$/); return m ? [m[1], m[2]] : ["Trait", t]; });
  document.querySelectorAll(".be_an").forEach(el => { const a = d.actions[+el.dataset.i]; if (a) a.n = el.value; });
  document.querySelectorAll(".be_ah").forEach(el => { const a = d.actions[+el.dataset.i]; if (a) a.hit = el.value === "" ? null : +el.value; });
  document.querySelectorAll(".be_ad").forEach(el => { const a = d.actions[+el.dataset.i]; if (a) a.dmg = el.value.split("+ ").map(x => x.trim().match(/^([\dd+\-]+)\s+([a-z]+)$/i)).filter(Boolean).map(m => [m[1], m[2].toLowerCase()]); });
  document.querySelectorAll(".be_ax").forEach(el => { const a = d.actions[+el.dataset.i]; if (a) a.d = el.value; });
  return d;
}
const BEAST_ACT = {
  // this character only (Build → Basics)
  beastImgSet: el => pickImage(async big => { (S.char.aspectImgs ||= {})["beastOwn|" + el.dataset.n] = big; save(); render(); toast("Picture saved for this character"); }),
  beastImgDel: el => { if (S.char.aspectImgs) delete S.char.aspectImgs["beastOwn|" + el.dataset.n]; save(); render(); },
  // shared by all druids (Wild Shape list in Class & Levels)
  beastShared: el => pickImage(async big => { const n = el.dataset.n; await setBeastImg(n, big); (S.char.aspectImgs ||= {})["beast|" + n] = big; save(); render(); toast("Shared picture saved for every " + n); }),
  beastSharedDel: el => { const n = el.dataset.n; setBeastImg(n, ""); if (S.char.aspectImgs) delete S.char.aspectImgs["beast|" + n]; save(); render(); },
  beastCopy: (el, e) => { e?.stopPropagation(); beastEditOpen(el.dataset.n, true); },
  beastEdit: (el, e) => { e?.stopPropagation(); beastEditOpen(el.dataset.n, false); },
  beastNew: () => beastEditOpen(null, false),
  beImg: () => { readBeastForm(); pickImage(async big => { S.modal.img = big; renderModal(); }); },
  beActAdd: () => { readBeastForm(); S.modal.d.actions.push({ n: "", hit: 4, dmg: [], d: "" }); renderModal(); },
  beActDel: el => { readBeastForm(); S.modal.d.actions.splice(+el.dataset.i, 1); renderModal(); },
  beSave: () => {
    const d = readBeastForm(), c = S.char, orig = S.modal.orig; if (!d.name) return toast("Give the beast a name");
    if (BEASTS[d.name]) return toast("That name is an official beast — choose another");
    c.ownBeasts ||= {}; if (orig && orig !== d.name) { delete c.ownBeasts[orig];
      const p = c.pools.wildForms || []; const i = p.indexOf(orig); if (i >= 0) p[i] = d.name;
      if (c.aspectImgs?.["beast|" + orig]) { c.aspectImgs["beast|" + d.name] = c.aspectImgs["beast|" + orig]; delete c.aspectImgs["beast|" + orig]; } }
    c.ownBeasts[d.name] = { ...d, own: true }; delete c.ownBeasts[d.name].name;
    if (S.modal.img) { setBeastImg(d.name, S.modal.img); (c.aspectImgs ||= {})["beast|" + d.name] = S.modal.img; }
    else if (orig && orig !== d.name && S.beastImgs[orig]) setBeastImg(d.name, S.beastImgs[orig]);
    closeModal(); save(); render(); toast("Saved " + d.name); },
  beDel: () => { const c = S.char, n = S.modal.orig; if (c.ownBeasts) delete c.ownBeasts[n]; c.pools.wildForms = (c.pools.wildForms || []).filter(x => x !== n); closeModal(); save(); render(); toast(n + " deleted"); }
};

// ---------- beast pictures: one shared picture per beast for all your druids ----------
// Kept on this device (DB "beastImgs"); a copy rides along inside each character that knows the form (c.aspectImgs["beast|…"]),
// so export, import and GitHub sync carry it to other devices, where it joins the shared store again.
S.beastImgs = S.beastImgs || {};
async function loadBeastImgs() { try { S.beastImgs = (await DB.get("beastImgs")) || {}; } catch (e) { S.beastImgs = {}; } }
// "" = picture removed on purpose (so copies inside other characters don't bring it back)
function beastImgShared(name, c) { const s = (S.beastImgs || {})[name]; if (s === "") return ""; return s || ((c || S.char)?.aspectImgs || {})["beast|" + name] || ""; }
// a picture this character uploaded for itself (Build → Basics) wins over the shared one (Wild Shape list)
function beastImg(name, c) { return ((c || S.char)?.aspectImgs || {})["beastOwn|" + name] || beastImgShared(name, c); }
async function setBeastImg(name, img) { S.beastImgs ||= {}; S.beastImgs[name] = img || ""; await DB.set("beastImgs", S.beastImgs); }
// take pictures a character brought along into the shared store, and give the character copies of shared pictures for its forms
async function syncBeastImgs(c) {
  if (!c) return false; let gained = false, changed = false; const m = c.aspectImgs ||= {};
  for (const k in m) if (k.startsWith("beast|")) { const n = k.slice(6); if (!(n in S.beastImgs)) { S.beastImgs[n] = m[k]; gained = true; } else if (S.beastImgs[n] === "") { delete m[k]; changed = true; } }
  if (gained) await DB.set("beastImgs", S.beastImgs);
  for (const n of c.pools?.wildForms || []) if (S.beastImgs[n] && m["beast|" + n] !== S.beastImgs[n]) { m["beast|" + n] = S.beastImgs[n]; changed = true; }
  return changed;
}
