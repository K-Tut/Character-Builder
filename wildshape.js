"use strict";
/* ============ Wild Shape: known Beast forms (Build) and turning into one (play sheet) ============
   2024 rules: max CR 1/4 (level 2), 1/2 (level 4), 1 (level 8, Fly Speed allowed); known forms 4 / 6 / 8.
   Circle of the Moon: max CR = Druid level ÷ 3 (min 1), AC at least 13 + Wis, Temp HP = 3 × Druid level (else = Druid level).
   While shape-shifted: AC, Speed, Str/Dex/Con and attacks come from the beast; you keep your HP, Int/Wis/Cha, proficiencies and features. */
const isMoon = D => !!(D.subs?.druid && /moon/i.test(D.subs.druid.name));
function wsMaxCR(D) { const l = D.cls.druid || 0; return isMoon(D) ? Math.max(1, Math.floor(l / 3)) : l >= 8 ? 1 : l >= 4 ? 0.5 : 0.25; }
const crText = cr => cr === 0.125 ? "1/8" : cr === 0.25 ? "1/4" : cr === 0.5 ? "1/2" : String(cr);
function beastOk(name, D) { const B = BEASTS[name]; if (!B) return false; return B.cr <= wsMaxCR(D) && (!B.speed.fly || (D.cls.druid || 0) >= 8); }
function beastSpeed(B) { return Object.entries(B.speed).map(([k, v]) => (k === "walk" ? "" : k + " ") + v.replace(/\.$/, "")).join(", "); }
function beastSummary(name) {
  const B = BEASTS[name]; if (!B) return "";
  const m = v => (v >= 10 ? "+" : "") + Math.floor((v - 10) / 2);
  return [`CR ${crText(B.cr)} · ${B.size} Beast · AC ${B.ac} · HP ${B.hp} · Speed ${beastSpeed(B)}`,
    `Str ${B.str} (${m(B.str)}) · Dex ${B.dex} (${m(B.dex)}) · Con ${B.con} (${m(B.con)})`,
    Object.keys(B.skills).length ? "Skills: " + Object.entries(B.skills).map(([k, v]) => k + " +" + v).join(", ") : "",
    Object.entries(B.senses).filter(([k]) => k !== "passive_perception").map(([k, v]) => k[0].toUpperCase() + k.slice(1) + " " + v).join(", "),
    ...B.traits.map(([n, d]) => n + ". " + d), ...B.actions.map(a => a.n + ". " + a.d), "(Stat block: SRD 5.2.1, CC-BY-4.0)"].filter(Boolean).join("\n");
}
// Build: the known forms are a pool, grouped by CR and limited to what you may pick
POOLS.wildForms = { label: "Wild Shape — known Beast forms", options: () => Object.keys(BEASTS),
  filter: (o, D) => beastOk(o, D), group: o => "CR " + crText(BEASTS[o]?.cr ?? 0), sort: (a, b) => (BEASTS[a].cr - BEASTS[b].cr) || a.localeCompare(b) };
CLASSES.druid.pools = { ...(CLASSES.druid.pools || {}), wildForms: step({ 2: 4, 4: 6, 8: 8 }) };

// play sheet: the buff that holds the form
BUFFS["Wild Shape"] = { min: 120, feature: true, icon: "🐾", fx: { wildShape: true }, label: "up to half your Druid level in hours",
  noteFn: b => { const B = BEASTS[b.mode]; if (!B) return ""; return `You are a ${b.mode}: AC, Speed (${beastSpeed(B)}), Str/Dex/Con and attacks from its stat block — you keep your HP, Int/Wis/Cha and proficiencies.` + (B.traits.length ? " Traits: " + B.traits.map(t => t[0]).join(", ") + "." : "") + (B.senses.darkvision ? " Darkvision " + B.senses.darkvision.replace(/\.$/, "") + "." : ""); } };
function applyWildShape(c, D, b, mark) {
  const B = BEASTS[b.mode]; if (!B) return;
  D.wildShape = { name: b.mode, B };
  // AC (Moon: at least 13 + Wis)
  const ac = isMoon(D) ? Math.max(B.ac, 13 + D.mod.wis) : B.ac; if (ac !== D.ac) { D.ac = ac; mark("ac", "Wild Shape"); }
  D.speed = parseInt(B.speed.walk) || 0; D.speedText = beastSpeed(B); mark("speed", "Wild Shape");
  // Str / Dex / Con from the beast; saves and skills follow (beast's skill bonus if higher)
  const oldDex = D.mod.dex;
  for (const a of ["str", "dex", "con"]) { D.score[a] = B[a]; D.mod[a] = Math.floor((B[a] - 10) / 2); D.save[a] = D.mod[a] + (D.saveProf.has(a) ? D.pb : 0); }
  for (const s of ALL_SKILLS) { const k = D.skill[s]; if (!k) continue;
    if (["str", "dex", "con"].includes(k.a)) k.v = D.mod[k.a] + (k.e ? 2 * D.pb : k.p ? D.pb : 0) + (k.bonus || []).reduce((t, x) => t + (parseInt(x) || 0), 0);
    if (B.skills[s] != null && B.skills[s] > k.v) k.v = B.skills[s]; }
  D.init += D.mod.dex - oldDex;
  if (D.passive) D.passive.perception = 10 + D.skill.Perception.v;
  // attacks: the beast's
  D.attacks = B.actions.filter(a => a.hit != null).map(a => ({ kind: "weapon", name: a.n, hit: a.hit, parts: (a.dmg || [["1", ""]]).map(([f, t]) => ({ f, type: t })), dtype: a.dmg?.[0]?.[1] || "",
    ranged: !!a.ranged, heavy: false, featDmg: [], baseProps: "Beast attack", props: "", notes: a.d.replace(/^.*?Hit:\s*/, "Hit: ").slice(0, 160), mastery: "", ab: "str", abMod: D.mod.str, wild: true }));
  mark("hit", "Wild Shape");
}
