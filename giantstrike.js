"use strict";
/* ============ Strike of the Giants (+ your own changes) ============
   The feat gives a damage button on melee / thrown weapon hits that uses one charge.
   In the feat (Build → feat → "Customize") you can rename it, change dice, damage type, save text and how many uses it has. */
const GIANT_STRIKES = {
  "Cloud Strike": { dice: "1d4", type: "thunder", save: "Wis", eff: "you are invisible to it until the start of your next turn (or until you attack / cast)" },
  "Fire Strike": { dice: "1d10", type: "fire", save: "", eff: "" },
  "Frost Strike": { dice: "1d6", type: "cold", save: "Con", eff: "its Speed is 0 until the start of your next turn" },
  "Hill Strike": { dice: "1d6", type: "weapon", save: "Str", eff: "it is knocked Prone" },
  "Stone Strike": { dice: "1d6", type: "force", save: "Str", eff: "it is pushed 10 ft away" },
  "Storm Strike": { dice: "1d6", type: "lightning", save: "Con", eff: "Disadvantage on its attacks until the start of your next turn" }
};
const GS_USES = [["pb", "Proficiency Bonus"], ["str", "Strength modifier"], ["dex", "Dexterity modifier"], ["con", "Constitution modifier"], ["int", "Intelligence modifier"], ["wis", "Wisdom modifier"], ["cha", "Charisma modifier"], ...[1, 2, 3, 4, 5, 6].map(n => [String(n), n + "×"])];
// the effective strike after your changes
function giantStrike(f) {
  const base = GIANT_STRIKES[f.picks?.strike] || null, cu = f.picks?.cust || {};
  if (!base && !cu.name) return null;
  return { name: cu.name || f.picks?.strike || "Giant Strike", dice: cu.dice || base?.dice || "1d6", type: cu.type || base?.type || "weapon",
    save: cu.save ?? base?.save ?? "", eff: cu.eff ?? base?.eff ?? "", uses: cu.uses || "pb", reset: cu.reset || "LR" };
}
function gsMax(D, uses) { return /^\d+$/.test(uses) ? +uses : uses === "pb" ? D.pb : Math.max(1, D.mod[uses] || 0); }
// derive(): resource
function gsResources(c, D) {
  D.feats.filter(f => f.name === "Strike of the Giants").forEach((f, i) => { const g = giantStrike(f); if (!g) return;
    const key = "giantstrike" + (i || "");
    D.resources.push({ key, name: g.name, max: gsMax(D, g.uses), reset: g.reset, feature: "Strike of the Giants", note: "once per turn on a melee or thrown weapon hit" }); });
}
// damage dialog: button that uses a charge
function gsRiders(c, D, a, melee, T) {
  const out = []; if (!a || a.kind !== "weapon" || !(melee || a.thrown)) return out;
  D.feats.filter(f => f.name === "Strike of the Giants").forEach((f, i) => { const g = giantStrike(f); if (!g) return;
    const m = String(g.dice).match(/(\d*)d(\d+)/); if (!m) return;
    const dc = 8 + D.pb + Math.max(D.mod.str, D.mod.con);
    out.push({ name: g.name, n: +(m[1] || 1), s: +m[2], type: g.type === "weapon" ? T : g.type, res: "giantstrike" + (i || ""),
      note: "once per turn" + (g.save ? ` · ${g.save} save DC ${dc} or ${g.eff}` : g.eff ? " · " + g.eff : "") }); });
  return out;
}
// Build: customize the feat
function gsCustomUI(path, f, D) {
  if (f?.name !== "Strike of the Giants") return "";
  const g = giantStrike(f), cu = f.picks?.cust || {}, base = GIANT_STRIKES[f.picks?.strike] || {}, open = S.ui.gsOpen === path;
  const inpt = (k, v, ph, w) => `<input data-act="gsCust" data-p="${esc(path)}" data-k="${k}" value="${esc(v || "")}" placeholder="${esc(ph || "")}" style="width:${w || 140}px">`;
  let h = `<div class="featspells"><div class="row small"><b>${g ? esc(g.name) : "Choose a giant above"}</b>${g ? `<span class="muted">+${esc(g.dice)} ${esc(g.type === "weapon" ? "weapon's type" : g.type)} · ${gsMax(D, g.uses)}× per ${g.reset === "SR" ? "Short" : "Long"} Rest</span>` : ""}
    <a href="#" class="small" data-act="gsOpen" data-k="${esc(path)}">${open ? "▾ close" : "✎ customize"}</a></div>`;
  if (!open) return h + `</div>`;
  h += `<div class="grid g2 small" style="gap:6px;margin-top:6px">
    <label>Name ${inpt("name", cu.name, f.picks?.strike || "Giant Strike")}</label>
    <label>Damage dice ${inpt("dice", cu.dice, base.dice || "1d6", 80)}</label>
    <label>Damage type <select data-act="gsCust" data-p="${esc(path)}" data-k="type"><option value="">default${base.type ? " (" + base.type + ")" : ""}</option><option value="weapon" ${cu.type === "weapon" ? "selected" : ""}>weapon's type</option>${DMG_TYPES.map(t => `<option value="${t.toLowerCase()}" ${cu.type === t.toLowerCase() ? "selected" : ""}>${t}</option>`).join("")}</select></label>
    <label>Uses <select data-act="gsCust" data-p="${esc(path)}" data-k="uses">${GS_USES.map(([v, l]) => `<option value="${v}" ${(cu.uses || "pb") === v ? "selected" : ""}>${l}</option>`).join("")}</select>
      per <select data-act="gsCust" data-p="${esc(path)}" data-k="reset"><option value="LR">Long Rest</option><option value="SR" ${cu.reset === "SR" ? "selected" : ""}>Short Rest</option></select></label>
    <label>Saving throw <select data-act="gsCust" data-p="${esc(path)}" data-k="save"><option value="">default${base.save ? " (" + base.save + ")" : ""}</option><option value="none" ${cu.save === "" ? "selected" : ""}>none</option>${["Str", "Dex", "Con", "Int", "Wis", "Cha"].map(a => `<option ${cu.save === a ? "selected" : ""}>${a}</option>`).join("")}</select></label>
    <label>On a failed save ${inpt("eff", cu.eff, base.eff || "effect", 200)}</label></div>
    <button class="small ghost" data-act="gsReset" data-p="${esc(path)}" style="margin-top:6px">↺ back to the book version</button>`;
  return h + `</div>`;
}
Object.assign(ACT, {
  gsOpen: (el, e) => { e.preventDefault(); S.ui.gsOpen = S.ui.gsOpen === el.dataset.k ? null : el.dataset.k; S.modal ? renderModal() : render(); },
  gsReset: el => { setPath(target(), el.dataset.p + ".picks.cust", {}); save(); S.modal ? renderModal() : render(); }
});
Object.assign(CHG, {
  gsCust: el => { const k = el.dataset.k, v = el.value.trim(), t = target(), cur = { ...(getPath(t, el.dataset.p + ".picks.cust") || {}) };
    if (k === "save") { if (v === "none") cur.save = ""; else if (v) cur.save = v; else delete cur.save; }
    else if (v) cur[k] = v; else delete cur[k];
    setPath(t, el.dataset.p + ".picks.cust", cur); }
});
