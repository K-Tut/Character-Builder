"use strict";
/* ============ Effects of own items ============
   An own item (Shop → ★ Own items) can carry effects: a class/subclass/species feature, a spell, a feat,
   a bonus (saves, initiative, speed, HP, AC, death saves, a skill, attack rolls) or a proficiency.
   Each effect is always on, or usable x times per Short/Long Rest (then it gets its own resource circles).
   Effects work while the character owns the item (and it isn't switched off in Items). */
const FX_TYPES = { feature: "Class / subclass / species feature", spell: "Spell", feat: "Feat", bonus: "Bonus", prof: "Proficiency" };
const FX_BONUS = [["save:all", "All saving throws"], ...ABILITIES.map(a => ["save:" + a, ABILITY_NAMES[a] + " saving throws"]), ["init", "Initiative"], ["speed", "Speed (ft)"], ["hp", "Max HP"],
  ["hplvl", "Max HP per level"], ["ac", "Armor Class"], ["death", "Death saving throws"], ["attack", "Attack rolls (weapons)"], ["spellatk", "Spell attacks and spell save DC"], ...ALL_SKILLS.map(s => ["skill:" + s, s + " checks"])];
const FX_PROF = { skill: "Skill", expert: "Skill expertise", save: "Saving throw", tool: "Tool", armor: "Armor", weapon: "Weapons", lang: "Language" };
const FX_ARMOR = ["Light armor", "Medium armor", "Heavy armor", "Shields"];
const FX_WEAPON = [["simple", "Simple weapons"], ["martial", "Martial weapons"]];

// every feature you could pick: [key, label]
function fxFeatureList() {
  if (fxFeatureList.cache) return fxFeatureList.cache;
  const out = [];
  for (const [cls, C] of Object.entries(CLASSES)) {
    featLevels(C.features).forEach(([f]) => out.push([xfKey(cls, "", f), C.name + ": " + f]));
    (CLASS_OPTIONS[cls] || []).forEach(f => out.push([xfKey(cls, "", f), C.name + ": " + f]));
    for (const [sk, s] of Object.entries(C.subclasses)) featLevels(s.features || {}).forEach(([f]) => { if (!/spells$/i.test(f)) out.push([xfKey(cls, sk, f), C.name + " (" + s.name + "): " + f]); });
  }
  for (const [id, sp] of Object.entries(SPECIES)) Object.values(sp.traits || {}).flat().forEach(n => { if (typeof n === "string" && !n.startsWith("@")) out.push(["sp:" + id + "||" + n, sp.name + ": " + n]); });
  const seen = new Set(); return fxFeatureList.cache = out.filter(([k]) => !seen.has(k) && seen.add(k));
}
function fxLabel(e) {
  const t = e.type, use = +e.uses ? ` · ${e.uses}× per ${e.reset === "SR" ? "Short" : "Long"} Rest` : "";
  if (t === "feature") { const x = xfParse(e.key || ""); return (x.name || "?") + use; }
  if (t === "spell") return "Spell: " + e.name + (+e.uses ? use + " (no slot)" : " (always prepared)");
  if (t === "feat") return "Feat: " + e.name + use;
  if (t === "bonus") return (FX_BONUS.find(b => b[0] === e.target)?.[1] || e.target) + " " + sgn(+e.value || 0) + use;
  if (t === "prof") return FX_PROF[e.kind] + ": " + (e.kind === "weapon" ? (FX_WEAPON.find(w => w[0] === e.value)?.[1] || e.value) : e.kind === "save" ? ABILITY_NAMES[e.value] || e.value : e.value) + use;
  return t;
}
// active effects of everything the character owns: [{...effect, src}]
function itemEffects(c) {
  const out = [];
  (c.items || []).concat(c.weapons || []).forEach(it => { if (!it || !it.effects || it.off || (it.qty != null && +it.qty <= 0 && !it.base)) return;
    it.effects.forEach((e, i) => out.push({ ...e, src: it.name, fxKey: "ifx_" + norm(it.name).replace(/ /g, "_") + "_" + i })); });
  return out;
}
// item features join the extra features (Build → Extra features)
function xfAll(c) { const a = (c.extraFeats || []).slice(); itemEffects(c).forEach(e => { if (e.type === "feature" && e.key && !a.includes(e.key)) a.push(e.key); }); return a; }
function xfItemSrc(c, k) { return itemEffects(c).find(e => e.type === "feature" && e.key === k)?.src || ""; }
function itemFeats(c) { return itemEffects(c).filter(e => e.type === "feat" && e.name).map(e => ({ name: e.name, picks: {}, src: "Item: " + e.src, path: "" })); }

// apply to derive() — called at the matching spots
function fxProfs(c, prof, exp, tools) {
  itemEffects(c).forEach(e => { if (e.type !== "prof" || +e.uses) return;
    if (e.kind === "skill" && SKILLS[e.value]) prof.add(e.value);
    if (e.kind === "expert" && SKILLS[e.value]) { prof.add(e.value); exp.add(e.value); }
    if (e.kind === "tool" && e.value) tools.add(e.value); });
}
function fxBonus(c, target) { return itemEffects(c).filter(e => e.type === "bonus" && !+e.uses && e.target === target).reduce((s, e) => s + (+e.value || 0), 0); }
function fxApply(c, D, stage) {
  const fx = itemEffects(c);
  if (stage === "saves") fx.forEach(e => { if (e.type === "prof" && e.kind === "save" && !+e.uses && ABILITIES.includes(e.value)) D.saveProf.add(e.value); });
  if (stage === "savesBonus") ABILITIES.forEach(a => { const v = fxBonus(c, "save:" + a) + fxBonus(c, "save:all"); if (v) D.save[a] += v; });
  if (stage === "skills") ALL_SKILLS.forEach(s => { const v = fxBonus(c, "skill:" + s); if (v) { D.skill[s].v += v; D.skill[s].bonus.push(sgn(v) + " item"); } });
  if (stage === "training") return fx.filter(e => e.type === "prof" && !+e.uses && (e.kind === "armor" || e.kind === "weapon"));
  if (stage === "langs") return fx.filter(e => e.type === "prof" && e.kind === "lang" && !+e.uses).map(e => [e.value, e.src]);
  if (stage === "resources") fx.forEach(e => { if (!+e.uses) return;
    if (e.type === "spell") { const n = norm(e.name); if (!D.freeCast[n]) D.freeCast[n] = e.fxKey; }
    D.resources.push({ key: e.fxKey, name: e.type === "spell" ? e.name + " (free cast)" : fxLabel({ ...e, uses: 0 }), max: +e.uses, reset: e.reset === "SR" ? "SR" : "LR", feature: e.type === "spell" ? e.name : e.src, src: e.src, spell: e.type === "spell" ? e.name : undefined, note: "from " + e.src }); });
  if (stage === "spells") fx.forEach(e => { if (e.type === "spell" && e.name && !D.alwaysSpells.some(x => norm(x.name) === norm(e.name))) D.alwaysSpells.push({ name: e.name, cls: "feat", src: e.src }); });
}

/* ---- the editor inside the own-item form ---- */
function fxEditor(e) {
  const list = e.effects || [], d = S.modal.fxNew;
  let h = `<div class="fxbox"><b class="small">Effects of this item</b>${list.length ? list.map((x, i) => `<div class="row small fxrow"><span class="chip acc">${esc(fxLabel(x))}</span><a href="#" data-act="fxDel" data-i="${i}">✕</a></div>`).join("") : `<p class="small muted" style="margin:2px 0">None yet — e.g. a spell, a feature, +1 to saves, a proficiency …</p>`}`;
  if (!d) return h + `<button class="small ghost" data-act="fxNew">＋ Add effect</button></div>`;
  h += `<div class="fxnew"><div class="row small"><label>Add <select id="fx_type" data-act="fxType">${Object.entries(FX_TYPES).map(([k, l]) => `<option value="${k}" ${d.type === k ? "selected" : ""}>${l}</option>`).join("")}</select></label></div><div class="row small">`;
  if (d.type === "feature" || d.type === "spell" || d.type === "feat") h += `</div>${fxPicked(d)}<div id="fxlist" class="fxlist">${fxBrowse(d)}</div><div class="row small">`;
  if (d.type === "bonus") h += `<label>Bonus to <select id="fx_target">${FX_BONUS.map(([k, l]) => `<option value="${k}" ${d.target === k ? "selected" : ""}>${l}</option>`).join("")}</select></label><label>by <input id="fx_value" type="number" value="${d.value ?? 1}" style="width:64px"></label>`;
  if (d.type === "prof") { const k = d.kind || "skill";
    h += `<label><select id="fx_kind" data-act="fxKind">${Object.entries(FX_PROF).map(([v, l]) => `<option value="${v}" ${k === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`;
    const opts = k === "skill" || k === "expert" ? ALL_SKILLS.map(s => [s, s]) : k === "save" ? ABILITIES.map(a => [a, ABILITY_NAMES[a]]) : k === "armor" ? FX_ARMOR.map(a => [a, a]) : k === "weapon" ? FX_WEAPON : null;
    h += opts ? `<select id="fx_value">${opts.map(([v, l]) => `<option value="${esc(v)}" ${d.value === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`
      : `<input id="fx_value" class="grow" value="${esc(d.value || "")}" placeholder="${k === "tool" ? "e.g. Thieves' Tools" : "e.g. Elvish"}">`; }
  h += `</div><div class="row small"><label>Use <select id="fx_mode"><option value="0">always</option>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}" ${+d.uses === n ? "selected" : ""}>${n}× per</option>`).join("")}</select></label>
    <select id="fx_reset"><option value="LR">Long Rest</option><option value="SR" ${d.reset === "SR" ? "selected" : ""}>Short Rest</option></select><span class="small muted">(rest only counts if not “always”)</span></div>
    <div class="row"><button class="small" data-act="fxAdd">Add</button><button class="small ghost" data-act="fxCancel">Cancel</button></div></div>`;
  return h + `</div>`;
}
/* ---- browse lists (like Build → Extra features) ---- */
function fxPicked(d) {
  const v = d.type === "feature" ? (d.key ? xfParse(d.key).name + " (" + (xfSource(xfParse(d.key))?.name || "") + ")" : "") : d.name;
  return v ? `<div class="small" style="margin:4px 0">Selected: <span class="chip acc">✓ ${esc(v)}</span></div>` : `<div class="small muted" style="margin:4px 0">Tap “Select” on one below.</div>`;
}
function fxRow(id, name, extra, text, on) {
  const open = (S.modal.fxNew.desc || "") === id;
  return `<div class="xfrow ${on ? "on" : ""}"><div class="row" style="flex-wrap:nowrap;gap:6px"><b class="grow">${esc(name)}</b>${extra ? `<span class="small muted">${esc(extra)}</span>` : ""}
    <a href="#" class="small" data-act="fxDesc" data-k="${esc(id)}">${open ? "▾ hide" : "▸ read"}</a><button class="small ${on ? "" : "ghost"}" data-act="fxPick" data-k="${esc(id)}">${on ? "✓" : "Select"}</button></div>
    ${open ? `<div class="desc xfdesc">${para(text()) || '<span class="muted small">No description imported.</span>'}</div>` : ""}</div>`;
}
function fxBrowse(d) {
  const open = d.open || [], tog = (k, label, extra, inner) => `<div class="fxgrp"><a href="#" class="fxsum" data-act="fxOpen" data-k="${esc(k)}">${open.includes(k) ? "▾" : "▸"} <b>${esc(label)}</b>${extra || ""}</a>${open.includes(k) ? inner() : ""}</div>`;
  if (d.type === "feature") {
    let h = Object.entries(CLASSES).map(([cls, C]) => tog(cls, C.name, "", () => `<div class="xflist">${featLevels(C.features).concat((CLASS_OPTIONS[cls] || []).map(f => [f, 0])).map(([f, lv]) => { const k = xfKey(cls, "", f); return fxRow(k, f, lv ? "level " + lv : "", () => xfText(cls, "", f), d.key === k); }).join("")}
      <p class="small muted" style="margin:8px 0 2px">Subclasses</p>${Object.entries(C.subclasses).sort((a, b) => (a[1].legacy ? 1 : 0) - (b[1].legacy ? 1 : 0) || a[1].name.localeCompare(b[1].name)).map(([sk, sb]) =>
        tog(cls + ":" + sk, sb.name, sb.legacy ? ` <span class="small muted">${esc(sb.src || "2014")}</span>` : "", () => `<div class="xflist">${featLevels(sb.features || {}).map(([f, lv]) => { const k = xfKey(cls, sk, f); return fxRow(k, f, "level " + lv, () => xfText(cls, sk, f), d.key === k); }).join("")}</div>`)).join("")}</div>`)).join("");
    h += tog("species", "Species", "", () => Object.entries(SPECIES).sort((a, b) => (a[1].legacy ? 1 : 0) - (b[1].legacy ? 1 : 0) || a[1].name.localeCompare(b[1].name)).map(([id, sp]) =>
      tog("sp:" + id, sp.name, "", () => `<div class="xflist">${Object.entries(sp.traits || {}).flatMap(([lv, a]) => a.map(t => [t, +lv])).filter(([t]) => !String(t).startsWith("@")).map(([t, lv]) => { const k = "sp:" + id + "||" + t; return fxRow(k, t, lv > 1 ? "level " + lv : "", () => xfSpText(id, t), d.key === k); }).join("")}</div>`)).join(""));
    return h;
  }
  if (d.type === "spell") {
    const q = norm(d.q || ""), L = d.lvl ?? "", list = (S.idx.spellList || []).filter(sp => (L === "" || sp.level === +L) && (!q || norm(sp.name).includes(q)));
    return `<div class="row small" style="margin-bottom:4px"><input id="fx_q" data-act-input="fxq" value="${esc(d.q || "")}" placeholder="🔍 search spells" class="grow">
      ${["", 0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => `<button class="small ${String(L) === String(l) ? "" : "ghost"}" data-act="fxLvl" data-k="${l}">${l === "" ? "all" : l === 0 ? "C" : l}</button>`).join("")}</div>
      <div id="fxres">${fxSpellRows(list, d)}</div>`;
  }
  if (d.type === "feat") {
    const cat = d.cat || "general", all = Object.values(featCatalog()).filter(f => (f.cat || "other") === cat).sort((a, b) => a.name.localeCompare(b.name));
    return `<div class="row small bftabs" style="margin-bottom:4px">${Object.entries(FEAT_CATS).map(([k, l]) => `<button class="small ${cat === k ? "" : "ghost"}" data-act="fxCat" data-k="${k}">${esc(l.replace(/ feats$/, ""))}</button>`).join("")}</div>
      <div class="xflist">${all.map(f => fxRow(f.name, f.name, "", () => featDesc(f.name), norm(d.name || "") === norm(f.name))).join("") || '<p class="small muted">None in this group.</p>'}</div>`;
  }
  return "";
}
function fxSpellRows(list, d) {
  if (!(S.idx.spellList || []).length) return `<p class="small muted">No spell data imported — type the name:</p><input id="fx_name" value="${esc(d.name || "")}" placeholder="Spell name">`;
  return `<div class="xflist">${list.slice(0, 80).map(sp => fxRow(sp.name, sp.name, (sp.level ? "level " + sp.level : "cantrip") + (sp.school ? " · " + sp.school : ""), () => [sp.time, sp.range, sp.dur].filter(Boolean).join(" · ") + "\n\n" + (sp.text || ""), norm(d.name || "") === norm(sp.name))).join("")}</div>${list.length > 80 ? `<p class="small muted">${list.length - 80} more — search to narrow it down.</p>` : list.length ? "" : '<p class="small muted">Nothing found.</p>'}`;
}
function readFxNew() { const d = S.modal.fxNew, v = id => document.getElementById(id); if (!d) return;
  if (v("fx_name")) d.name = v("fx_name").value.trim(); if (v("fx_q")) d.q = v("fx_q").value;
  if (v("fx_target")) d.target = v("fx_target").value; if (v("fx_value")) d.value = d.type === "bonus" ? +v("fx_value").value || 0 : v("fx_value").value.trim();
  if (v("fx_kind")) d.kind = v("fx_kind").value; if (v("fx_mode")) d.uses = +v("fx_mode").value || 0; if (v("fx_reset")) d.reset = v("fx_reset").value; }
Object.assign(ACT, {
  fxNew: () => { readCiForm(); S.modal.fxNew = { type: "feature", uses: 0, reset: "LR" }; renderModal(); },
  fxOpen: (el, e) => { e.preventDefault(); readCiForm(); readFxNew(); const a = S.modal.fxNew.open ||= [], k = el.dataset.k, i = a.indexOf(k); i >= 0 ? a.splice(i, 1) : a.push(k); renderModal(); },
  fxDesc: (el, e) => { e.preventDefault(); readCiForm(); readFxNew(); const d = S.modal.fxNew; d.desc = d.desc === el.dataset.k ? "" : el.dataset.k; renderModal(); },
  fxPick: el => { readCiForm(); readFxNew(); const d = S.modal.fxNew; if (d.type === "feature") d.key = el.dataset.k; else d.name = el.dataset.k; renderModal(); },
  fxLvl: el => { readCiForm(); readFxNew(); S.modal.fxNew.lvl = el.dataset.k === "" ? "" : +el.dataset.k; renderModal(); },
  fxCat: el => { readCiForm(); readFxNew(); S.modal.fxNew.cat = el.dataset.k; renderModal(); },
  fxCancel: () => { readCiForm(); S.modal.fxNew = null; renderModal(); },
  fxDel: (el, e) => { e.preventDefault(); readCiForm(); S.modal.edit.effects.splice(+el.dataset.i, 1); renderModal(); },
  fxAdd: () => { readCiForm(); readFxNew(); const d = S.modal.fxNew, out = { type: d.type, uses: +d.uses || 0, reset: d.reset || "LR" };
    if (d.type === "feature") { if (!d.key) return toast("Select a feature first"); out.key = d.key; }
    if (d.type === "spell" || d.type === "feat") { if (!d.name) return toast("Select one first"); out.name = d.name; }
    if (d.type === "bonus") { out.target = d.target || "save:all"; out.value = +d.value || 0; if (!out.value) return toast("Enter a bonus, e.g. 1"); }
    if (d.type === "prof") { out.kind = d.kind || "skill"; out.value = d.value || (out.kind === "skill" || out.kind === "expert" ? ALL_SKILLS[0] : out.kind === "save" ? "str" : out.kind === "armor" ? FX_ARMOR[0] : out.kind === "weapon" ? "simple" : ""); if (!out.value) return toast("Enter what you become proficient in"); }
    (S.modal.edit.effects ||= []).push(out); S.modal.fxNew = null; renderModal(); },
  itemFxToggle: (el, e) => { e?.stopPropagation(); const it = S.char.items[+el.dataset.i]; if (it) it.off = !it.off; save(); render(); }
});
Object.assign(CHG, {
  fxType: el => { readCiForm(); readFxNew(); S.modal.fxNew = { type: el.value, uses: S.modal.fxNew.uses, reset: S.modal.fxNew.reset }; },
  fxKind: el => { readCiForm(); readFxNew(); S.modal.fxNew.kind = el.value; S.modal.fxNew.value = ""; }
});
document.addEventListener("input", e => {
  if (e.target.dataset.actInput === "fxq" && S.modal?.fxNew) { const d = S.modal.fxNew; d.q = e.target.value; const L = d.lvl ?? "", q = norm(d.q);
    const r = document.getElementById("fxres"); if (r) r.innerHTML = fxSpellRows((S.idx.spellList || []).filter(sp => (L === "" || sp.level === +L) && (!q || norm(sp.name).includes(q))), d); }
});
