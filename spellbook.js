"use strict";
/* ============ Wizard spellbook (2024) ============
   Known spells live in c.spellbook [{name, level}]; c.spells (cls "wizard") are the PREPARED ones + cantrips.
   Spellbook size: 6 level-1 spells at level 1, +2 per Wizard level after that,
   + School Savant (2024 subclasses): 2 spells of the school at level 3, +1 each time a new spell-slot level unlocks (Wizard 5, 7, 9 … 17).
   Prepared spells are picked from the spellbook (Build → Spells or after a Long Rest).
   Ritual spells in the spellbook can be cast as rituals even when not prepared — they show on the Spells page. */
const BOOK_CLASSES = ["wizard"];
function bookSavant(D) {
  const sub = D.subs.wizard, wl = D.cls.wizard || 0;
  if (!sub || sub.legacy || wl < 3) return null;
  const f = Object.values(sub.features || {}).flat().find(n => /^\w+ Savant$/.test(n)); if (!f) return null;
  const school = f.replace(/ Savant$/, "").replace(/^Evocation$/, "Evocation");
  const n = 2 + [5, 7, 9, 11, 13, 15, 17].filter(l => wl >= l).length;
  return { school, feature: f, n };
}
function bookMax(D) {
  const wl = D.cls.wizard || 0; if (!wl) return null;
  const base = 6 + 2 * (wl - 1), sav = bookSavant(D);
  return { base, sav, total: base + (sav ? sav.n : 0) };
}
function bookLevel(s) { return spellInfo(s.name)?.level ?? s.level ?? 1; }
// first time: the wizard's prepared spells become the spellbook
function bookMigrate(c, D) {
  if (!D.cls.wizard || c.spellbook) return;
  c.spellbook = c.spells.filter(s => s.cls === "wizard" && bookLevel(s) > 0).map(s => ({ name: s.name, level: bookLevel(s) }));
}
function bookHas(c, name) { return (c.spellbook || []).some(x => norm(x.name) === norm(name)); }
function bookCounter(c, D) {
  const m = bookMax(D); if (!m) return "";
  const n = (c.spellbook || []).length, sav = m.sav, nSch = sav ? (c.spellbook || []).filter(x => spellInfo(x.name)?.school === sav.school).length : 0;
  return `<span class="chip ${n > m.total ? "warn" : n === m.total ? "acc" : ""}" title="6 at level 1, +2 per Wizard level${sav ? `, +${sav.n} from ${sav.feature}` : ""}">📕 Spellbook ${n} / ${m.total}</span>`
    + `<div class="small muted" style="margin:4px 0">6 spells at level 1 + 2 per Wizard level after that = <b>${m.base}</b>${sav ? ` · <b>${esc(sav.feature)}</b>: +${sav.n} free ${esc(sav.school)} spells (2 at level 3, +1 for each new spell level) — you have ${nSch} ${esc(sav.school)} spell${nSch === 1 ? "" : "s"} in your book` : ""}</div>`;
}
// the mode switch shown in Build → Spells for a wizard
function bookTabs(c, D, cs) {
  const mode = S.ui.wizMode || ((c.spellbook || []).length ? "prep" : "book");
  const mine = c.spells.filter(s => s.cls === cs.cls), nC = mine.filter(s => bookLevel(s) === 0).length, nP = mine.length - nC;
  return `<div class="row wizmode"><button class="${mode === "book" ? "" : "ghost"}" data-act="wizMode" data-k="book">📕 Spellbook (known)</button><button class="${mode === "prep" ? "" : "ghost"}" data-act="wizMode" data-k="prep">✔ Prepared + cantrips</button></div>
    <div class="row">${bookCounter(c, D)}<span class="chip ${nC > cs.cantrips ? "acc" : ""}">Cantrips ${nC} / ${cs.cantrips}</span><span class="chip ${nP > cs.prepared ? "warn" : ""}">Prepared ${nP} / ${cs.prepared}</span>
      <span class="chip">Max spell level ${cs.maxLvl}</span><span class="chip">Save DC ${cs.dc} · Attack ${sgn(cs.atk)} (${ABILITY_NAMES[cs.ability]})</span></div>
    <p class="small muted" style="margin:4px 0">${mode === "book" ? "Tick the spells written in your spellbook. You prepare from these (here or after a Long Rest)." : "Prepare spells from your spellbook (Ritual spells in the book can be cast as rituals without preparing them)."}</p>`;
}
function wizBookMode(cs) { return cs && BOOK_CLASSES.includes(cs.cls) && S.modal?.type !== "longRest" && (S.ui.wizMode || ((target().spellbook || []).length ? "prep" : "book")) === "book"; }
// filter for spellList()
function bookFilter(c, cs, list) {
  if (!cs || !BOOK_CLASSES.includes(cs.cls) || !c.spellbook) return list;
  if (wizBookMode(cs)) return list.filter(s => s.level > 0);
  const bk = new Set(c.spellbook.map(x => norm(x.name)));
  return list.filter(s => s.level === 0 ? S.modal?.type !== "longRest" : bk.has(norm(s.name)));
}
// level-up: add new spells to the book
function bookLevelUp(D, d) {
  const m = bookMax(D); if (!m) return "";
  const cs = D.casters.find(x => x.cls === "wizard"); if (!cs) return "";
  const book = d.spellbook || [], q = norm(S.ui.lubq || ""), has = new Set(book.map(x => norm(x.name)));
  let list = (S.idx.spellList || []).filter(s => s.level > 0 && s.level <= cs.maxLvl && (s.classes || []).includes("wizard") && (S.ui.spLegacy !== false || !s.legacy));
  if (q) list = list.filter(s => norm(s.name).includes(q));
  const sav = m.sav;
  return `<div class="lvl"><b>📕 Spellbook</b> <span class="chip ${book.length > m.total ? "warn" : book.length === m.total ? "acc" : ""}">${book.length} / ${m.total}</span>
    <span class="small muted">— add ${Math.max(0, m.total - book.length)} more${sav ? ` (incl. ${esc(sav.school)} spells from ${esc(sav.feature)})` : ""}</span>
    <div style="margin:4px 0">${book.map(x => `<span class="chip acc">${esc(x.name)} <a href="#" data-act="bookDel" data-n="${esc(x.name)}">✕</a></span>`).join("")}</div>
    <input id="lubq" placeholder="Search Wizard spells…" value="${esc(S.ui.lubq || "")}" data-act-input="lubq" style="width:100%">
    <div id="lublist" class="lubook">${bookPickRows(list, has)}</div></div>`;
}
function bookPickRows(list, has) {
  if (!(S.idx.spellList || []).length) return `<p class="small muted">No spell data imported.</p>`;
  return list.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).slice(0, 150).map(s => `<label class="lubrow"><input type="checkbox" data-act="bookToggle" data-n="${esc(s.name)}" data-l="${s.level}" ${has.has(norm(s.name)) ? "checked" : ""}>
    <b>${esc(s.name)}</b> <span class="small muted">L${s.level}${s.school ? " · " + esc(s.school) : ""}${s.ritual ? " · Ritual" : ""}</span></label>`).join("") || `<p class="small muted">Nothing found.</p>`;
}
function bookRemove(t, name) {
  t.spellbook = (t.spellbook || []).filter(x => norm(x.name) !== norm(name));
  t.spells = t.spells.filter(s => !(s.cls === "wizard" && norm(s.name) === norm(name)));
}
Object.assign(ACT, {
  wizMode: (el, e) => { e?.preventDefault(); S.ui.wizMode = el.dataset.k; render(); },
  bookDel: (el, e) => { e.preventDefault(); bookRemove(target(), el.dataset.n); if (S.modal) renderModal(); else { save(); render(); } }
});
Object.assign(CHG, {
  bookToggle: el => { const t = target(), n = el.dataset.n; t.spellbook ||= [];
    if (el.checked) { if (!bookHas(t, n)) t.spellbook.push({ name: n, level: +el.dataset.l || 1 }); } else bookRemove(t, n); }
});
document.addEventListener("input", e => {
  if (e.target.dataset.actInput === "lubq" && S.draft) { S.ui.lubq = e.target.value; const D = derive(S.draft), cs = D.casters.find(x => x.cls === "wizard"), q = norm(S.ui.lubq), has = new Set((S.draft.spellbook || []).map(x => norm(x.name)));
    const list = (S.idx.spellList || []).filter(s => s.level > 0 && s.level <= (cs?.maxLvl || 1) && (s.classes || []).includes("wizard") && (S.ui.spLegacy !== false || !s.legacy) && (!q || norm(s.name).includes(q)));
    const l = document.getElementById("lublist"); if (l) l.innerHTML = bookPickRows(list, has); }
});
