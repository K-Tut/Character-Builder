"use strict";
/* ============ Alchemist elixirs + Poisoner doses ============
   Alchemist (Artificer 3): after a Long Rest you get elixirs (2 at level 3, 3 at 5, 4 at 9, 5 at 15) —
   pick or roll each one in the Long Rest window; they show under Resources until drunk.
   Extra elixirs: spend a spell slot and choose the effect.
   Poisoner feat: poison doses are a resource you refill by brewing (1 hour, 50 GP), not by resting. */
const ELIXIRS = [   // Experimental Elixir table, short summaries in our own words
  { n: 1, name: "Healing", text: l => `The drinker regains ${l >= 15 ? 4 : l >= 9 ? 3 : 2}d8 + your Int modifier Hit Points.`, roll: (l, D) => ({ kind: "dmg", title: "Healing elixir", formula: `${l >= 15 ? 4 : l >= 9 ? 3 : 2}d8+${Math.max(0, D.mod.int)}`, note: "Hit Points regained" }) },
  { n: 2, name: "Swiftness", text: () => "The drinker's Speed increases by 10 feet for 1 hour." },
  { n: 3, name: "Resilience", text: () => "The drinker gets +1 to AC for 10 minutes." },
  { n: 4, name: "Boldness", text: l => `For ${l >= 15 ? "1 hour" : l >= 9 ? "10 minutes" : "1 minute"}, the drinker rolls 1d4 and adds it to every attack roll and saving throw.` },
  { n: 5, name: "Flight", text: () => "The drinker gains a Fly Speed of 10 feet for 10 minutes." },
  { n: 6, name: "Transformation", text: () => "The drinker is changed as if by Alter Self (it chooses the change) for 10 minutes." }
];
function isAlchemist(c, D) { return D.subs.artificer?.name === "Alchemist" && (D.cls.artificer || 0) >= 3; }
function elixirCount(D) { const l = D.cls.artificer || 0; return l >= 15 ? 5 : l >= 9 ? 4 : l >= 5 ? 3 : l >= 3 ? 2 : 0; }
const rollElixir = () => ELIXIRS[rollDie(6) - 1].name;
const elixirOf = name => ELIXIRS.find(e => e.name === name);
// Resources card: the elixirs you have, instead of dots
function elixirUI(c, D) {
  const list = c.play.elixirs || [], l = D.cls.artificer || 0;
  return `<span class="elixirs">${list.length ? list.map((e, i) => `<button class="small chip acc" data-act="elixirUse" data-i="${i}" title="${esc(elixirOf(e)?.text(l) || "")}">🧪 ${esc(e)}</button>`).join("") : '<span class="small muted">none left</span>'}
    <button class="small ghost" data-act="elixirNew" title="Make one more with a spell slot">＋ slot</button></span>`;
}
// Long Rest window: pick or roll each elixir
function elixirLRUI(D) {
  const c = S.char; if (!isAlchemist(c, D)) return "";
  const n = elixirCount(D), M = S.modal; M.elixirs ||= Array(n).fill(""); M.elixirs.length = n;
  return `<div class="card" style="margin:10px 0"><h3 style="margin-top:0">🧪 Experimental Elixirs <span class="small muted">(${n})</span></h3>
    <p class="small muted" style="margin:0 0 6px">Choose what you got, or roll. Unset ones are rolled when you finish the rest.</p>
    ${M.elixirs.map((v, i) => `<div class="row small" style="margin:4px 0;align-items:center"><b>${i + 1}.</b>
      <select data-act="elixirPick" data-i="${i}"><option value="">— roll —</option>${ELIXIRS.map(e => `<option ${v === e.name ? "selected" : ""}>${e.n}. ${e.name}</option>`.replace(`>${e.n}. ${e.name}<`, ` value="${e.name}">${e.n}. ${e.name}<`)).join("")}</select>
      <button class="small ghost" data-act="elixirRoll" data-i="${i}">🎲</button>${v ? `<span class="muted">${esc(elixirOf(v).text(D.cls.artificer))}</span>` : ""}</div>`).join("")}
    <button class="small" data-act="elixirRoll" data-i="all">🎲 Roll all</button>
    <details class="small" style="margin-top:6px"><summary>Experimental Elixir table</summary>${ELIXIRS.map(e => `<div><b>${e.n} ${e.name}.</b> ${esc(e.text(D.cls.artificer))}</div>`).join("")}</details></div>`;
}
function elixirFinish(c, D) { if (!isAlchemist(c, D)) return; const M = S.modal || {}; const n = elixirCount(D);
  c.play.elixirs = Array.from({ length: n }, (_, i) => (M.elixirs || [])[i] || rollElixir()); }
// Poisoner: dose damage on a weapon hit
function poisonerRiders(c, D, a) {
  const f = D.feats.find(x => x.name === "Poisoner"); if (!f || !a || a.kind !== "weapon") return [];
  const r = D.resources.find(x => x.key === "poisondose"); if (!r) return [];
  const ab = f.abil || f.picks?.abil || (D.mod.dex >= D.mod.int ? "dex" : "int"), dc = 8 + D.pb + D.mod[ab];
  return [{ name: "Poison dose", n: 2, s: 8, type: "poison", res: "poisondose", note: `Con save DC ${dc}: on a fail 2d8 Poison and Poisoned until the end of your next turn (apply the dose as a Bonus Action first)` }];
}
Object.assign(ACT, {
  elixirRoll: el => { const M = S.modal; if (el.dataset.i === "all") M.elixirs = M.elixirs.map(() => rollElixir()); else M.elixirs[+el.dataset.i] = rollElixir(); renderModal(); },
  elixirUse: (el, e) => { e?.stopPropagation(); const c = S.char, D = derive(c), i = +el.dataset.i, name = (c.play.elixirs || [])[i]; if (!name) return;
    openModal({ type: "info", title: "🧪 " + name + " elixir", sub: "Bonus Action: drink it or give it to a creature within 5 ft", html: `<p>${esc(elixirOf(name)?.text(D.cls.artificer) || "")}</p><div class="foot"><button data-act="elixirDrink" data-i="${i}">Drunk / given away</button></div>` }); },
  elixirDrink: el => { const c = S.char, D = derive(c), i = +el.dataset.i, name = c.play.elixirs[i]; c.play.elixirs.splice(i, 1); save(); render(); closeModal();
    const e = elixirOf(name); if (e?.roll) Dice.ask(e.roll(D.cls.artificer, D)); else toast(name + " elixir used"); },
  elixirNew: (el, e) => { e?.stopPropagation(); const D = derive(S.char), free = D.slots.map((n, i) => [i + 1, n - (+S.char.play.slots[i + 1] || 0)]).filter(x => x[1] > 0);
    if (!free.length) return toast("No spell slot left");
    openModal({ type: "info", title: "🧪 New elixir", sub: "Magic action with Alchemist's Supplies · uses a spell slot · you choose the effect",
      html: `<div class="row small"><label>Effect <select id="elxNew">${ELIXIRS.map(x => `<option value="${x.name}">${x.n}. ${x.name}</option>`).join("")}</select></label>
        <label>Slot <select id="elxSlot">${free.map(([l, n]) => `<option value="${l}">Level ${l} (${n} left)</option>`).join("")}</select></label></div><div class="foot"><button data-act="elixirMake">Create</button></div>` }); },
  elixirMake: () => { const c = S.char, v = document.getElementById("elxNew").value, l = +document.getElementById("elxSlot").value;
    c.play.slots[l] = (+c.play.slots[l] || 0) + 1; (c.play.elixirs ||= []).push(v); save(); render(); closeModal(); toast("🧪 " + v + " elixir created (level " + l + " slot used)"); },
  poisonBrew: (el, e) => { e?.stopPropagation(); const c = S.char, D = derive(c), r = D.resources.find(x => x.key === "poisondose"); if (!r) return;
    const gp = +(c.coins?.gp || 0); if (gp < 50) return toast("Brewing needs 50 GP of materials (you have " + gp + " GP)");
    c.coins.gp = gp - 50; c.play.used.poisondose = 0; save(); render(); toast("⚗ Brewed " + r.max + " poison doses (−50 GP, 1 hour)"); }
});
Object.assign(CHG, { elixirPick: el => { S.modal.elixirs[+el.dataset.i] = el.value; } });

/* ---- Artificer: which plans are made into items after a Long Rest ----
   c.replicated = names of the plans you turned into items (max per level). Only those show on the sheet;
   before you ever choose, all known plans are shown as before. */
function repMax(D) { const l = D.cls.artificer || 0; return l >= 18 ? 6 : l >= 14 ? 5 : l >= 10 ? 4 : l >= 6 ? 3 : l >= 2 ? 2 : 0; }
function repKnown(c, D) { return (c.pools?.plans || []).slice(0, D.pools.plans?.max || 0); }
function repLRUI(D) {
  const c = S.char, plans = repKnown(c, D), max = repMax(D); if (!max || !plans.length) return "";
  const M = S.modal; M.rep ||= (c.replicated || plans.slice(0, max)).filter(p => plans.includes(p));
  return `<div class="card" style="margin:10px 0"><h3 style="margin-top:0">🛠 Replicate Magic Items <span class="small muted">(${M.rep.length} / ${max})</span></h3>
    <p class="small muted" style="margin:0 0 6px">Your plans — tick the ones you make into items now. Only these appear on your sheet.</p>
    ${plans.map(p => { const on = M.rep.includes(p); return `<label class="row small" style="margin:3px 0;align-items:center"><input type="checkbox" data-act="repPick" data-n="${esc(p)}" ${on ? "checked" : ""} ${!on && M.rep.length >= max ? "disabled" : ""}> <b>${esc(p)}</b></label>`; }).join("")}</div>`;
}
function repFinish(c, M) { if (M?.rep) c.replicated = M.rep.slice(); }
Object.assign(CHG, { repPick: el => { const M = S.modal, n = el.dataset.n; M.rep = el.checked ? [...new Set([...(M.rep || []), n])] : (M.rep || []).filter(x => x !== n); } });

/* ---- Sorcerer: Metamagic quick reference on the Spells page ----
   Use → dialog with the cost, paid from Sorcery Points (or from Mana with the spell-point variant). */
const METAMAGIC_COST = { "Careful Spell": 1, "Distant Spell": 1, "Empowered Spell": 1, "Extended Spell": 1, "Heightened Spell": 2, "Quickened Spell": 2, "Seeking Spell": 1, "Subtle Spell": 1, "Transmuted Spell": 1, "Twinned Spell": 1 };
function mmPool(c, D) {   // [left, max, label]
  if (D.spellPoints) { const used = +c.play.used.spellpoints || 0; return [Math.max(0, D.spellPoints.max - used), D.spellPoints.max, "Mana"]; }
  const r = D.resources.find(x => x.key === "sorcery"); if (!r) return [0, 0, "Sorcery Points"];
  return [Math.max(0, r.max - (+c.play.used.sorcery || 0)), r.max, "Sorcery Points"];
}
function metamagicUI(c, D) {
  if (!D.cls.sorcerer || !D.pools.metamagic) return "";
  const list = (c.pools?.metamagic || []).slice(0, D.pools.metamagic.max); if (!list.length) return "";
  const [left, max, lbl] = mmPool(c, D);
  return `<div class="card mmcard" style="margin:10px 0"><h3 style="margin:0 0 4px">✨ Metamagic <span class="small muted">${left} / ${max} ${lbl} left</span></h3>
    ${list.map(m => `<div class="row small mmrow" style="align-items:center;gap:6px;padding:5px 0;border-bottom:1px dashed var(--line)"><b class="grow">${esc(m)}</b>
      <span class="chip">${METAMAGIC_COST[m] ?? "?"} ${lbl === "Mana" ? "mana" : "SP"}</span>
      <a href="#" class="small" data-act="mmInfo" data-n="${esc(m)}">ⓘ</a><button class="small" data-act="mmUse" data-n="${esc(m)}">Use</button></div>`).join("")}</div>`;
}
Object.assign(ACT, {
  mmInfo: (el, e) => { e.preventDefault(); openModal({ type: "info", title: el.dataset.n, sub: "Metamagic · costs " + (METAMAGIC_COST[el.dataset.n] ?? "?") + " Sorcery Point(s)", html: para(optionText("metamagic", el.dataset.n)) || '<p class="muted small">No description imported.</p>' }); },
  mmUse: el => { const c = S.char, D = derive(c), n = el.dataset.n, cost = METAMAGIC_COST[n] ?? 1, [left, , lbl] = mmPool(c, D);
    openModal({ type: "info", title: "✨ " + n, sub: `Costs ${cost} ${lbl === "Mana" ? "mana" : "Sorcery Point" + (cost === 1 ? "" : "s")} · you have ${left} left`,
      html: `${para(optionText("metamagic", n)) || ""}<div class="row" style="align-items:center;gap:8px;margin-top:8px"><label class="small">Spend <input id="mmCost" type="number" min="0" value="${cost}" style="width:64px"> ${lbl === "Mana" ? "mana" : "SP"}</label>
        <button data-act="mmSpend" data-n="${esc(n)}" ${left < cost ? "disabled" : ""}>Spend</button>${left < cost ? `<span class="small warn">not enough ${esc(lbl)}</span>` : ""}</div>` }); },
  mmSpend: el => { const c = S.char, D = derive(c), v = Math.max(0, +document.getElementById("mmCost")?.value || 0), [left, , lbl] = mmPool(c, D);
    if (v > left) return toast("Not enough " + lbl);
    const key = D.spellPoints ? "spellpoints" : "sorcery"; c.play.used[key] = (+c.play.used[key] || 0) + v; save(); render(); closeModal(); toast(`✨ ${el.dataset.n}: −${v} ${lbl === "Mana" ? "mana" : "SP"} (${left - v} left)`); }
});
