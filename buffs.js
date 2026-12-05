"use strict";
/* ============ SPELL EFFECTS: cast a spell on yourself or a companion and see it on the sheet ============
   c.play.buffs = [{ id, spell, target: "self" | companion key, mode, lvl, at }]
   BUFFS describes what each spell changes. min = duration in minutes (for the label and rests), conc = Concentration.
   fx: ac (+n), acMin (AC at least), mageArmor, speed (+ft), speedMul, hpMax(L) (+max HP), temp(L, D) (temp HP once),
       hit (+to weapon attacks), dmg {n, s, type, sign} (weapon damage dice), attackDie / saveDie / checkDie (d4 added to those d20 rolls),
       cond (a condition while it lasts), note (shown in the banner).
*/
const BUFFS = {
  "Shield of Faith": { min: 10, conc: true, fx: { ac: 2 }, note: "+2 AC" },
  "Divine Favor": { min: 1, fx: { dmg: { n: 1, s: 4, type: "radiant" } }, note: "weapon hits deal +1d4 Radiant" },
  "Enlarge/Reduce": { min: 1, conc: true, modes: {
    Enlarge: { fx: { dmg: { n: 1, s: 4, type: "", sign: 1 } }, note: "one size larger · Advantage on Strength checks and saves · weapon hits +1d4" },
    Reduce: { fx: { dmg: { n: 1, s: 4, type: "", sign: -1 } }, note: "one size smaller · Disadvantage on Strength checks and saves · weapon hits −1d4" } } },
  "Bless": { min: 1, conc: true, fx: { attackDie: 4, saveDie: 4 }, note: "+1d4 to attack rolls and saving throws" },
  "Bane": { min: 1, conc: true, fx: { attackDie: -4, saveDie: -4 }, note: "−1d4 to attack rolls and saving throws" },
  "Guidance": { min: 1, conc: true, fx: { checkDie: 4 }, note: "+1d4 to ability checks (the chosen skill)" },
  "Haste": { min: 1, conc: true, fx: { ac: 2, speedMul: 2 }, note: "+2 AC · Speed doubled · Advantage on Dexterity saves · one extra action each turn. When it ends: Incapacitated until the end of the next turn" },
  "Mage Armor": { min: 480, fx: { mageArmor: true }, note: "base AC 13 + Dex while not wearing armor" },
  "Barkskin": { min: 60, fx: { acMin: 17 }, note: "AC can't be lower than 17" },
  "Longstrider": { min: 60, fx: { speed: 10 }, note: "+10 ft Speed" },
  "Aid": { min: 480, fx: { hpMax: L => 5 * Math.max(1, L - 1) }, note: "Hit Point maximum and current HP increased" },
  "Heroism": { min: 1, conc: true, note: "immune to Frightened · Temporary HP equal to the caster's spellcasting modifier at the start of each turn" },
  "Stoneskin": { min: 60, conc: true, note: "Resistance to Bludgeoning, Piercing and Slashing damage" },
  "Fly": { min: 10, conc: true, note: "Fly Speed 60 ft" },
  "Invisibility": { min: 60, conc: true, fx: { cond: "Invisible" }, note: "Invisible until it attacks, deals damage or casts a spell" },
  "Greater Invisibility": { min: 1, conc: true, fx: { cond: "Invisible" }, note: "Invisible" },
  "Blur": { min: 1, conc: true, note: "attackers have Disadvantage (unless they don't rely on sight)" },
  "Mirror Image": { min: 1, note: "three illusory duplicates" },
  "Shield": { min: 0, label: "until the start of your next turn", fx: { ac: 5 }, note: "+5 AC, no damage from Magic Missile" },
  "Magic Weapon": { min: 60, fx: { hit: L => L >= 6 ? 3 : L >= 4 ? 2 : 1, dmgFlat: L => L >= 6 ? 3 : L >= 4 ? 2 : 1 }, note: "the weapon is magical: bonus to attack and damage rolls" },
  "Elemental Weapon": { min: 60, conc: true, modes: { Acid: {}, Cold: {}, Fire: {}, Lightning: {}, Thunder: {} }, fx: { hit: L => L >= 7 ? 3 : L >= 5 ? 2 : 1, dmg: { n: 1, s: 4, type: "mode" } }, note: "the weapon deals extra elemental damage" },
  "Crusader's Mantle": { min: 1, conc: true, fx: { dmg: { n: 1, s: 4, type: "radiant" } }, note: "weapon hits +1d4 Radiant (you and allies in 30 ft)" },
  "Spirit Shroud": { min: 1, conc: true, modes: { Radiant: {}, Necrotic: {}, Cold: {} }, fx: { dmg: { n: 1, s: 8, type: "mode", any: true } }, note: "hits within 10 ft +1d8 · targets can't regain HP" },
  "Protection from Evil and Good": { min: 10, conc: true, note: "Aberrations, Celestials, Elementals, Fey, Fiends and Undead have Disadvantage on attacks against the target" },
  "Death Ward": { min: 480, note: "the first time it would drop to 0 HP, it drops to 1 HP instead" },
  "Freedom of Movement": { min: 60, note: "not slowed by Difficult Terrain; can't be Paralyzed or Restrained by magic" },
  "Armor of Agathys": { min: 60, fx: { temp: L => 5 * L }, note: "Temporary HP; a creature that hits it in melee takes Cold damage" },
  "False Life": { min: 0, label: "instant", fx: { temp: L => 2 * 4 + 4 + 5 * (L - 1) }, note: "Temporary HP (average shown — roll 2d4 + 4)" },
  "Resistance": { min: 1, conc: true, note: "when it takes damage of the chosen type, reduce it by 1d4" },
  "Jump": { min: 1, note: "jump distance up to 30 ft" },
  "See Invisibility": { min: 60, note: "sees invisible creatures and objects" },
  "Darkvision": { min: 480, note: "Darkvision 150 ft" },
  "Water Breathing": { min: 1440, note: "breathes underwater" },
  "Pass without Trace": { min: 60, conc: true, note: "+10 to Dexterity (Stealth) checks" },
  "Protection from Energy": { min: 60, conc: true, modes: { Acid: {}, Cold: {}, Fire: {}, Lightning: {}, Thunder: {} }, note: "Resistance to the chosen damage type" }
};
// features you switch on (not spells): Innate Sorcery, Aasimar Celestial Revelation …  feature: true = no slot, ends with ✕ / rests
Object.assign(BUFFS, {
  "Innate Sorcery": { min: 1, feature: true, icon: "🔮", fx: { spellDC: 1, spellAdv: true }, note: "Spell save DC +1 · Advantage on spell attack rolls (Sorcerer spells)" },
  "Heavenly Wings": { min: 1, feature: true, icon: "🪽", fx: { pbDmg: "radiant", fly: true }, note: "Fly Speed equal to your Speed · once per turn +PB Radiant damage to one target you hit" },
  "Inner Radiance": { min: 1, feature: true, icon: "☀️", fx: { pbDmg: "radiant" }, note: "Bright light 10 ft; at the end of each of your turns, creatures within 10 ft take Radiant damage = PB · once per turn +PB Radiant damage" },
  "Necrotic Shroud": { min: 1, feature: true, icon: "💀", fx: { pbDmg: "necrotic" }, note: "Creatures within 10 ft (not allies) make a Cha save or are Frightened of you until the end of your next turn · once per turn +PB Necrotic damage" }
});
Object.assign(BUFFS, {
  "Vow of Enmity": { min: 1, feature: true, icon: "🎯", fx: { atkAdv: true }, note: "Advantage on attack rolls against the creature you chose (within 30 ft) · if it drops to 0 HP you can move the vow to another creature" },
  "Sacred Weapon": { min: 10, feature: true, icon: "🗡️", fx: { hitCha: true }, note: "Add your Charisma modifier to attack rolls with the weapon · it sheds bright light 20 ft · its damage can be Radiant" },
  "Peerless Athlete": { min: 60, feature: true, icon: "🏃", fx: {}, note: "Advantage on Strength (Athletics) and Dexterity (Acrobatics) checks · long and high jumps +10 ft" }
});
// Battle Familiar (Arcana Unleashed, level 2): cast on your Find Familiar familiar → it fights with the battle familiar stat block
BUFFS["Battle Familiar"] = { min: 60, compOnly: ["familiar"], fx: { battleFam: true },
  note: "Your familiar uses the battle familiar stat block (keeps its HP, creature type and familiar features) and can attack. It gains Temporary HP; the spell ends early when they are gone.",
  modes: { Brute: { fx: { temp: L => 30 + 5 * (L - 2) }, note: "Brute: AC +2, 30 + 5/level above 2 Temp HP" }, Flyer: { fx: { temp: L => 20 + 5 * (L - 2) }, note: "Flyer: fly 30 ft (hover), swim 30 ft, Flyby" }, Stalker: { fx: { temp: L => 20 + 5 * (L - 2) }, note: "Stalker: Prowl (move half Speed without Opportunity Attacks, then Hide)" } } };
BUFFS["Form of Dread"] = { min: 1, feature: true, icon: "👻", fx: {}, note: "Temp HP 1d10 + Warlock level · immune to Frightened · once per turn when you hit with an attack, the target makes a Wisdom save or is Frightened of you until the end of your next turn",
  onStart: (c, D) => Dice.ask({ kind: "dmg", title: "Form of Dread — Temporary HP", formula: "1d10+" + (D.cls.warlock || 0), onDone: r => { const P = c.play; if (r.total > (+P.temp || 0)) { P.temp = r.total; toast("Temporary HP: " + r.total); } else toast("You keep your " + P.temp + " Temporary HP (higher)"); save(); render(); } }) };
// resources whose use switches an effect on (spend a dot → banner + numbers)
const RES_BUFF = { innate: "Innate Sorcery", dread: "Form of Dread" };
// switch a feature buff on (called when you spend Innate Sorcery / Form of Dread or pick a Celestial Revelation form)
function featureBuff(c, name, resKey, mode) {
  const P = c.play; P.buffs = (P.buffs || []).filter(b => !(b.res && b.res === resKey));
  P.buffs.push({ id: "b" + Date.now().toString(36), spell: name, target: "self", lvl: 1, at: Date.now(), res: resKey, mode: mode || "" });
  const B = buffInfo(name); if (B?.onStart) setTimeout(() => B.onStart(c, derive(c)), 50);
}
// the picture of an active transformation (Form of Dread, Celestial Revelation …) if you added one
function buffPortrait(c) {
  const m = c.aspectImgs || {}, img = b => (b.spell === "Wild Shape" && typeof beastImg === "function" && beastImg(b.mode, c)) || m["buff|" + b.spell] || "";
  const list = buffsOn(c, "self").filter(b => img(b));
  return list.length ? img(list[list.length - 1]) : "";
}
// transformations this character can use (for the picture editor in Build)
function buffFeatures(D) {
  const out = [];
  (D.resources || []).forEach(r => { if (RES_BUFF[r.key]) out.push(RES_BUFF[r.key]); (r.forms || []).forEach(f => { if (buffInfo(f)) out.push(f); }); });
  return [...new Set(out)];
}
const buffDirect = name => BUFFS[name] || BUFFS[Object.keys(BUFFS).find(k => norm(k) === norm(name))];
// a homebrew copy works like its original buff, with its own damage type
const buffInfo = name => { const B = buffDirect(name); if (B || !name || typeof spellBaseOf !== "function") return B;
  const base = spellBaseOf(name), BB = base && buffDirect(base); if (!BB) return undefined;
  const dmg = BB.fx?.dmg; if (!dmg) return BB;
  const t = spellDType(name, dmg.type); if (t === dmg.type) return BB;
  return { ...BB, fx: { ...BB.fx, dmg: { ...dmg, type: t } }, note: (BB.note || "").replace(new RegExp(dmg.type, "i"), t[0].toUpperCase() + t.slice(1)) }; };
function buffFx(b) { const B = buffInfo(b.spell); if (!B) return {}; const m = B.modes?.[b.mode] || {}; return { ...(B.fx || {}), ...(m.fx || {}) }; }
function buffNote(b) { const B = buffInfo(b.spell); if (B?.noteFn) return B.noteFn(b); return (B?.modes?.[b.mode]?.note) || B?.note || ""; }
function buffDur(B) { if (B.label) return B.label; const m = B.min; return m >= 1440 ? m / 1440 + " day" + (m > 1440 ? "s" : "") : m >= 60 ? m / 60 + " hour" + (m > 60 ? "s" : "") : m + " minute" + (m > 1 ? "s" : ""); }
const buffsOn = (c, target) => (c.play?.buffs || []).filter(b => b.target === target && buffInfo(b.spell));

// changes on the character (called at the end of derive)
function applyBuffsSelf(c, D) {
  D.buffed = {}; const mark = (k, n) => (D.buffed[k] ||= []).push(n);
  for (const b of buffsOn(c, "self")) {
    const f = buffFx(b), L = b.lvl || 1;
    if (f.mageArmor && D.armor?.kind === "none") { const v = 13 + D.mod.dex + (c.shield ? 2 : 0); if (v > D.ac) { D.ac = v; mark("ac", b.spell); } }
    if (f.ac) { D.ac += f.ac; mark("ac", b.spell); }
    if (f.acMin && D.ac < f.acMin) { D.ac = f.acMin; mark("ac", b.spell); }
    if (f.speed) { D.speed += f.speed; mark("speed", b.spell); }
    if (f.speedMul) { D.speed *= f.speedMul; mark("speed", b.spell); }
    if (f.hpMax) { D.hpMax += f.hpMax(L); mark("hp", b.spell); }
    if (f.hit) { const h = typeof f.hit === "function" ? f.hit(L) : f.hit; D.attacks.forEach(a => { a.hit += h; a.buffHit = (a.buffHit || []).concat(b.spell); }); mark("hit", b.spell); }
    if (f.dmg || f.dmgFlat || f.pbDmg) mark("dmg", b.spell);
    if (f.spellDC) { const up = x => { if (x) x.dc += f.spellDC; }; (D.casters || []).forEach(up); (D.featCasters || []).forEach(up); up(D.speciesCast);
      (D.spellAttacks || []).forEach(a => { if (a.mode === "save" && typeof a.dc === "number") a.dc += f.spellDC; }); mark("dc", b.spell); }
    if (f.spellAdv) { D.spellAdv = (D.spellAdv || []).concat(b.spell); mark("spellatk", b.spell); }
    if (f.atkAdv) D.atkAdv = (D.atkAdv || []).concat(b.spell);
    if (f.wildShape && typeof applyWildShape === "function") applyWildShape(c, D, b, mark);
    if (f.hitCha) { const h = Math.max(1, D.mod.cha); D.attacks.forEach(a => { if (!a.ranged || true) { a.hit += h; a.buffHit = (a.buffHit || []).concat(b.spell); } }); mark("hit", b.spell); }
    if (f.fly) { D.flyNote = b.spell; mark("speed", b.spell); }
  }
}
// changes on a companion's stat block
function applyBuffsComp(c, key, s) {
  const out = { ...s, buffed: {} }, mark = (k, n) => (out.buffed[k] ||= []).push(n);
  for (const b of buffsOn(c, key)) {
    const f = buffFx(b), L = b.lvl || 1;
    if (f.battleFam) {   // the battle familiar stat block (HP stays the familiar's own)
      const m = b.mode || "Brute", half = Math.floor(L / 2);
      out.ac = 11 + L + (m === "Brute" ? 2 : 0); mark("ac", b.spell);
      out.speed = "40 ft" + (m === "Flyer" ? ", fly 30 ft (hover), swim 30 ft" : ""); mark("speed", b.spell);
      out.ab = abl([16, 16, 12, 8, 13, 10]); out.saves = Object.fromEntries(["str", "dex", "con", "int", "wis", "cha"].map(a => [a, Math.floor(((out.ab[a] || 10) - 10) / 2) + half]));
      out.type = (s.type || "").split(" ")[0] + " " + (s.type || "").split(" ").slice(1).join(" ") + " · Battle Familiar (" + m + ")";
      out.extra = [s.extra, "Immune to Charmed and Frightened"].filter(Boolean).join("; ");
      out.traits = [["Battle Familiar (" + m + ")", "Its stats are the battle familiar's while the spell lasts (1 hour); it keeps its HP, creature type and familiar features. The spell ends early when its Temporary HP are gone."],
        ["Talented", `Add ${half} (half the spell's level) to its ability checks and saving throws.`]].concat(m === "Flyer" ? [["Flyby", "It doesn't provoke Opportunity Attacks when it flies out of an enemy's reach."]] : [], (s.traits || []).filter(t => /Telepathic|Touch Spells/.test(t[0])));
      out.actions = [{ name: "Rend", hit: b.atk ?? 5, parts: [{ f: "1d8+" + (3 + L), type: "force" }], note: `melee spell attack, reach 5 ft · Multiattack: ${Math.max(1, half)} Rend${half > 1 ? "s" : ""}` + (m === "Stalker" ? " (one can be Prowl)" : "") }]
        .concat((s.actions || []).filter(a => a.save));   // keeps Energy Pulse (Elemental Familiar)
      if (m === "Stalker") out.traits.push(["Prowl", "It moves up to half its Speed without provoking Opportunity Attacks, then can take the Hide action."]);
      mark("hit", b.spell); continue;
    }
    if (f.mageArmor) { const v = 13 + Math.floor(((+s.ab?.dex || 10) - 10) / 2); if (v > out.ac) { out.ac = v; mark("ac", b.spell); } }
    if (f.ac) { out.ac = (+out.ac || 10) + f.ac; mark("ac", b.spell); }
    if (f.acMin && out.ac < f.acMin) { out.ac = f.acMin; mark("ac", b.spell); }
    if (f.speed || f.speedMul) { out.speed = (out.speed || "") + " (" + (f.speed ? "+" + f.speed + " ft" : "×" + f.speedMul) + ")"; mark("speed", b.spell); }
    if (f.hpMax) { out.hpMax = (+out.hpMax || 1) + f.hpMax(L); mark("hp", b.spell); }
    if (f.hit || f.dmg || f.dmgFlat) {
      out.actions = (out.actions || []).map(a => { const h = f.hit ? (typeof f.hit === "function" ? f.hit(L) : f.hit) : 0, fl = f.dmgFlat ? f.dmgFlat(L) : 0, d = f.dmg;
        const parts = (a.parts || []).slice(); if (fl) parts[0] = { ...parts[0], f: parts[0].f + "+" + fl };
        if (d) parts.push({ f: (d.sign < 0 ? "-" : "") + d.n + "d" + d.s, type: d.type === "mode" ? norm(b.mode) : d.type || parts[0]?.type || "" });
        return { ...a, hit: (+a.hit || 0) + h, parts, buffed: (a.buffed || []).concat(b.spell) }; });
      mark("hit", b.spell);
    }
  }
  return out;
}
// damage riders from your own active spells (added to weapon damage rolls, pre-selected)
function buffRiders(c, D, a, out) {
  for (const b of buffsOn(c, "self")) {
    const f = buffFx(b), d = f.dmg; if (!d && !f.dmgFlat && !f.pbDmg) continue;
    if (f.pbDmg) { if (!out.some(r => r.name === b.spell)) out.push({ name: b.spell, flat: D.pb, type: f.pbDmg, note: "once per turn", auto: true }); continue; }
    if (a.kind !== "weapon" && !d?.any) continue;
    const ex = out.find(r => norm(r.name) === norm(b.spell)); if (ex) { ex.auto = true; ex.spell = false; continue; }
    if (d) out.push({ name: b.spell, n: d.n, s: d.s, sign: d.sign || 1, type: d.type === "mode" ? norm(b.mode) : d.type || a.dtype || "", note: "active spell", auto: true });
    if (f.dmgFlat) out.push({ name: b.spell + " (bonus)", flat: f.dmgFlat(b.lvl || 1), type: a.dtype || "", auto: true });
  }
}
// d4s on d20 rolls: Bless / Bane (attacks, saves), Guidance (checks). Companion rolls start with "Name: ".
function buffD20(c, title) {
  const t = String(title || ""), comp = (typeof companionList === "function" ? companionList(c, derive(c)) : []).find(x => t.startsWith(x.name + ": "));
  const target = comp ? comp.key : "self", out = [];
  const isSave = / save$/i.test(t), isCheck = / check$/i.test(t) && !isSave, isAtk = !isSave && !isCheck && !/initiative|damage/i.test(t);
  for (const b of buffsOn(c, target)) { const f = buffFx(b);
    if (isAtk && f.attackDie) out.push({ n: 1, s: Math.abs(f.attackDie), sign: Math.sign(f.attackDie), label: b.spell });
    if (isSave && f.saveDie) out.push({ n: 1, s: Math.abs(f.saveDie), sign: Math.sign(f.saveDie), label: b.spell });
    if (isCheck && f.checkDie) out.push({ n: 1, s: f.checkDie, sign: 1, label: b.spell }); }
  return out;
}
// banner under the name / picture
function buffBanner(c, target) {
  const list = buffsOn(c, target); if (!list.length) return "";
  return `<div class="buffbar">${list.map(b => { const B = buffInfo(b.spell);
    return `<div class="buff"><span class="bicon">${B.icon || "✨"}</span><div class="grow"><b>${esc(b.spell)}${b.mode ? " (" + esc(b.mode) + ")" : ""}</b>${b.lvl > 1 ? ` <span class="small muted">level ${b.lvl}</span>` : ""}
      <div class="small">${esc(buffNote(b))}</div><div class="small muted">lasts ${esc(buffDur(B))}${B.conc ? " · Concentration" : ""}${b.at ? (B.feature ? " · since " : " · cast ") + new Date(b.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</div></div>
      <button class="small ghost" data-act="buffEnd" data-id="${b.id}" title="End it">✕ End</button></div>`; }).join("")}</div>`;
}
const glowIf = (arr) => arr && arr.length ? ` buffed" title="${esc(arr.join(", "))}` : "";

// ---------- casting ----------
function mCast() {
  const M = S.modal, c = S.char, D = derive(c), B = buffInfo(M.spell), si = spellInfo(M.spell), base = si?.level ?? M.level ?? 1, P = c.play;
  const comps = (typeof companionList === "function" ? companionList(c, D) : []).filter(x => !B.compOnly || B.compOnly.includes(x.key));
  const opts = [];
  if (base > 0) {
    const fr = D.freeCast?.[norm(M.spell)], res = fr && D.allResources?.find(r => r.key === fr); if (res) { const left = res.max - (P.used[fr] || 0); opts.push([`res:${fr}`, `free cast (${left} left)`, left > 0]); }
    D.slots.forEach((n, j) => { const L = j + 1; if (L < base) return; const left = n - (P.slots[L] || 0); opts.push([`slot:${L}`, `level ${L} slot (${left} left)`, left > 0]); });
    if (D.pact && D.pact.lvl >= base) { const left = D.pact.n - (+P.pact || 0); opts.push(["pact", `pact slot, level ${D.pact.lvl} (${left} left)`, left > 0]); }
    if (D.spellPoints) { const left = D.spellPoints.max - (+P.used.spellpoints || 0); for (let L = base; L <= D.spellPoints.maxLvl; L++) opts.push([`pts:${L}`, `level ${L} — ${SPELL_POINT_COST[L]} spell points (${left} left)`, left >= SPELL_POINT_COST[L] && !(L >= 6 && P.used["splvl" + L])]); }
    opts.push(["none", "don't use a slot (already paid / item)", true]);
  }
  const first = opts.find(o => o[2]);
  return `<h2>✨ Cast ${esc(M.spell)}</h2><p class="small muted">${esc(B.note || "")} · lasts ${esc(buffDur(B))}${B.conc ? " · Concentration" : ""}</p>
    ${B.summon ? `<div>` : `<p style="margin:10px 0 4px"><b>On whom?</b></p>`}<div class="row" ${B.summon ? 'style="display:none"' : ""}>
      ${B.compOnly ? "" : `<label class="eqopt ${M.target === "self" ? "on" : ""}"><input type="radio" name="ct" data-act="castTarget" value="self" ${M.target === "self" ? "checked" : ""}> ${esc(c.name)} (yourself)</label>`}
      ${comps.map(x => `<label class="eqopt ${M.target === x.key ? "on" : ""}"><input type="radio" name="ct" data-act="castTarget" value="${esc(x.key)}" ${M.target === x.key ? "checked" : ""}> ${esc(x.name)}</label>`).join("")}</div>
    ${B.summon ? "</div>" : ""}${B.modes ? `<p style="margin:10px 0 4px"><b>${B.summon ? "Which kind of " + esc(sumInfo(M.spell)?.label || "creature") + "?" : "Option"}</b></p><select id="cast_mode">${Object.keys(B.modes).map(m => `<option ${m === M.mode ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>${Object.values(B.modes).some(x => x.note) ? `<div class="small muted" style="margin-top:4px">${Object.entries(B.modes).map(([k, x]) => x.note ? esc(x.note) : "").filter(Boolean).join("<br>")}</div>` : ""}` : ""}
    ${opts.length ? `<p style="margin:10px 0 4px"><b>Spell slot</b></p><select id="cast_slot">${opts.map(o => `<option value="${o[0]}" ${o[2] ? "" : "disabled"} ${o === first ? "selected" : ""}>${esc(o[1])}</option>`).join("")}</select>` : ""}
    ${B.conc && (P.buffs || []).some(b => buffInfo(b.spell)?.conc) ? `<p class="small warn" style="margin-top:8px">You are already concentrating on ${esc((P.buffs || []).filter(b => buffInfo(b.spell)?.conc).map(b => b.spell).join(", "))} — casting this ends it.</p>` : ""}
    <div class="foot"><button class="ghost" data-act="modalClose">Cancel</button><button data-act="castGo">✨ Cast</button></div>`;
}
const BUFF_ACT = {
  castOpen: (el, e) => { e?.stopPropagation(); openModal({ type: "cast", spell: el.dataset.n, level: +el.dataset.l || 1, target: el.dataset.t || "self", mode: "" }); },
  castGo: () => {
    const c = S.char, D = derive(c), M = S.modal, P = c.play, B = buffInfo(M.spell), si = spellInfo(M.spell), base = si?.level ?? M.level ?? 1;
    const U = D.spellUses?.[norm(M.spell)]; if (U?.spend) { if ((+P.used[U.key] || 0) >= U.max) return toast("No casts of " + M.spell + " left — regain them after a Long Rest"); P.used[U.key] = (+P.used[U.key] || 0) + 1; }
    const v = document.getElementById("cast_slot")?.value || "none"; let lvl = base;
    if (v.startsWith("slot:")) { lvl = +v.slice(5); P.slots[lvl] = (P.slots[lvl] || 0) + 1; }
    else if (v === "pact") { lvl = D.pact.lvl; P.pact = (+P.pact || 0) + 1; }
    else if (v.startsWith("pts:")) { lvl = +v.slice(4); P.used.spellpoints = (+P.used.spellpoints || 0) + SPELL_POINT_COST[lvl]; if (lvl >= 6) P.used["splvl" + lvl] = 1; }
    else if (v.startsWith("res:")) { const k = v.slice(4); P.used[k] = (P.used[k] || 0) + 1; }
    const mode = document.getElementById("cast_mode")?.value || "";
    P.buffs ||= [];
    if (B.conc) { const ended = P.buffs.filter(b => buffInfo(b.spell)?.conc).map(b => b.spell); P.buffs = P.buffs.filter(b => !buffInfo(b.spell)?.conc); if (ended.length) toast("Concentration on " + ended.join(", ") + " ended");
      if (!P.conditions.includes("Concentrating")) P.conditions.push("Concentrating"); }
    P.buffs = P.buffs.filter(b => !(b.spell === M.spell && b.target === M.target));
    const fx = { ...(B.fx || {}), ...(B.modes?.[mode]?.fx || {}) };
    const bestAtk = Math.max(...(D.casters || []).map(x => x.atk), ...(D.featCasters || []).map(x => x.atk), 0) || (D.pb + 3);
    const bestDc = Math.max(...(D.casters || []).map(x => x.dc), ...(D.featCasters || []).map(x => x.dc), 0) || (8 + D.pb + 3);
    if (B.min > 0 || B.label !== "instant") P.buffs.push({ id: Date.now().toString(36), spell: M.spell, target: M.target, mode, lvl, at: Date.now(), atk: bestAtk, dc: bestDc });
    // one-off effects on hit points
    const st = M.target === "self" ? null : companionList(c, D).find(x => x.key === M.target)?.st;
    if (fx.hpMax) { const n = fx.hpMax(lvl); if (st) { if (st.hp !== undefined) st.hp += n; } else if (P.hp !== null && P.hp !== undefined) P.hp += n; }
    if (fx.temp) { const n = fx.temp(lvl); if (st) st.temp = Math.max(+st.temp || 0, n); else P.temp = Math.max(+P.temp || 0, n); }
    if (fx.cond) { const arr = st ? (st.cond ||= []) : P.conditions; if (!arr.includes(fx.cond)) arr.push(fx.cond); }
    closeModal(); save(); render(); toast(B.summon ? `${M.spell}: your ${sumInfo(M.spell)?.short || "creature"} (${mode}) appears — tap its bubble on your portrait` : `${M.spell} cast on ${M.target === "self" ? "yourself" : companionList(c, D).find(x => x.key === M.target)?.name || "companion"}`);
  },
  buffEnd: el => { const c = S.char, P = c.play, b = (P.buffs || []).find(x => x.id === el.dataset.id); if (!b) return;
    P.buffs = P.buffs.filter(x => x !== b); const B = buffInfo(b.spell), fx = buffFx(b); if (b.res && P.active) delete P.active[b.res];
    if (fx.battleFam && c.comps?.[b.target]) c.comps[b.target].temp = 0;   // its remaining Temporary HP vanish
    if (B?.conc && !P.buffs.some(x => buffInfo(x.spell)?.conc)) P.conditions = P.conditions.filter(x => x !== "Concentrating");
    if (fx.cond) { if (b.target === "self") P.conditions = P.conditions.filter(x => x !== fx.cond); else { const st = c.comps?.[b.target] || (c.ownComps || []).find(o => "own:" + o.id === b.target); if (st?.cond) st.cond = st.cond.filter(x => x !== fx.cond); } }
    if (fx.hpMax && b.target === "self") { const D = derive(c); P.hp = Math.min(P.hp ?? D.hpMax, D.hpMax); }
    save(); render(); toast(b.spell + " ended"); }
};
const BUFF_CHG = { castTarget: el => { S.modal.target = el.value; } };
// rests: a long rest ends everything; a short rest (1 hour) ends spells of 1 hour or less
function restBuffs(c, long) { const P = c.play; if (!P.buffs) return; P.buffs = long ? [] : P.buffs.filter(b => (buffInfo(b.spell)?.min || 0) > 60); if (!P.buffs.some(b => buffInfo(b.spell)?.conc)) P.conditions = (P.conditions || []).filter(x => x !== "Concentrating"); }
