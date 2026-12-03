"use strict";
/* ============ Summoning spells (2024): casting one creates a temporary companion with the spirit's stat block ============
   Numbers from the 2024 Player's Handbook stat blocks (via aidedd.org); trait texts are short summaries.
   stat(L, mode, atk, dc) → companion stat block for spell level L, chosen option, your spell attack bonus and save DC. */
const half = L => Math.max(1, Math.floor(L / 2));
const SUMMONS = {
  "Summon Beast": { base: 2, label: "Bestial Spirit", short: "Beast", icon: "🐺", opts: ["Air", "Land", "Water"],
    stat: (L, m, atk) => ({ type: "Small Beast", ac: 11 + L, hpMax: (m === "Air" ? 20 : 30) + 5 * (L - 2), speed: "30 ft" + (m === "Air" ? ", fly 60 ft" : m === "Land" ? ", climb 30 ft" : ", swim 30 ft"),
      ab: abl([18, 11, 16, 4, 14, 5]), senses: "Darkvision 60 ft", traits: [m === "Air" ? ["Flyby", "Doesn't provoke Opportunity Attacks when it flies out of an enemy's reach."] : ["Pack Tactics", "Advantage on attacks against a creature if an ally of the spirit is within 5 ft of it and isn't Incapacitated."]].concat(m === "Water" ? [["Water Breathing", "Can breathe only underwater."]] : []),
      actions: [{ name: "Rend", hit: atk, parts: [{ f: `1d8+${4 + L}`, type: "piercing" }], note: `melee, reach 5 ft · Multiattack: ${half(L)}` }] }) },
  "Summon Fey": { base: 3, label: "Fey Spirit", short: "Fey", icon: "🧚", opts: ["Fuming", "Mirthful", "Tricksy"],
    stat: (L, m, atk, dc) => ({ type: "Small Fey", ac: 12 + L, hpMax: 30 + 10 * (L - 3), speed: "30 ft, fly 30 ft", ab: abl([13, 16, 14, 14, 11, 16]), senses: "Darkvision 60 ft", extra: "Immune to Charmed",
      traits: [["Fey Step (Bonus Action)", "Teleports up to 30 ft to a space it can see, then: " + { Fuming: "Advantage on its next attack roll this turn.", Mirthful: `one creature within 10 ft makes a DC ${dc} Wisdom save or is Charmed by you and the spirit for 1 minute or until it takes damage.`, Tricksy: "fills a 10-ft Cube within 5 ft with magical Darkness until the end of its next turn." }[m]]],
      actions: [{ name: "Fey Blade", hit: atk, parts: [{ f: `2d6+${3 + L}`, type: "force" }], note: `melee, reach 5 ft · Multiattack: ${half(L)}` }] }) },
  "Summon Undead": { base: 3, label: "Undead Spirit", short: "Undead", icon: "💀", opts: ["Ghostly", "Putrid", "Skeletal"],
    stat: (L, m, atk, dc) => ({ type: "Medium Undead", ac: 11 + L, hpMax: (m === "Skeletal" ? 20 : 30) + 10 * (L - 3), speed: "30 ft" + (m === "Ghostly" ? ", fly 40 ft (hover)" : ""), ab: abl([12, 16, 15, 4, 10, 9]), senses: "Darkvision 60 ft",
      extra: "Immune to Necrotic and Poison damage; Exhaustion, Frightened, Paralyzed, Poisoned",
      traits: m === "Ghostly" ? [["Incorporeal Passage", "Moves through creatures and objects as Difficult Terrain; ending a turn inside an object shunts it out and deals 1d10 Force damage per 5 ft."]] : m === "Putrid" ? [["Festering Aura", `Creatures starting their turn within 5 ft make a DC ${dc} Constitution save or are Poisoned until the start of their next turn.`]] : [],
      actions: [m === "Ghostly" ? { name: "Deathly Touch", hit: atk, parts: [{ f: `1d8+${3 + L}`, type: "necrotic" }], note: "melee, reach 5 ft · target Frightened until the end of its next turn" }
        : m === "Putrid" ? { name: "Rotting Claw", hit: atk, parts: [{ f: `1d6+${3 + L}`, type: "slashing" }], note: "melee, reach 5 ft · a Poisoned target is also Paralyzed until the end of its next turn" }
        : { name: "Grave Bolt", hit: atk, parts: [{ f: `2d4+${3 + L}`, type: "necrotic" }], note: "ranged, 150 ft" }].map(a => ({ ...a, note: a.note + ` · Multiattack: ${half(L)}` })) }) },
  "Summon Aberration": { base: 4, label: "Aberrant Spirit", short: "Aberration", icon: "👁", opts: ["Beholderkin", "Mind Flayer", "Slaad"],
    stat: (L, m, atk, dc) => ({ type: "Medium Aberration", ac: 11 + L, hpMax: 40 + 10 * (L - 4), speed: "30 ft" + (m === "Beholderkin" ? ", fly 30 ft (hover)" : ""), ab: abl([16, 10, 15, 16, 10, 6]), senses: "Darkvision 60 ft", extra: "Immune to Psychic damage",
      traits: m === "Slaad" ? [["Regeneration", "Regains 5 HP at the start of its turn if it has at least 1 HP."]] : m === "Mind Flayer" ? [["Whispering Aura", `At the start of each of its turns, each creature other than you within 5 ft makes a DC ${dc} Wisdom save or takes 2d6 Psychic damage.`]] : [],
      actions: [m === "Beholderkin" ? { name: "Eye Ray", hit: atk, parts: [{ f: `1d8+${3 + L}`, type: "psychic" }], note: "ranged, 150 ft" } : m === "Mind Flayer" ? { name: "Psychic Slam", hit: atk, parts: [{ f: `1d8+${3 + L}`, type: "psychic" }], note: "melee, reach 5 ft" }
        : { name: "Claw", hit: atk, parts: [{ f: `1d10+${3 + L}`, type: "slashing" }], note: "melee, reach 5 ft · target can't regain HP until the start of the spirit's next turn" }].map(a => ({ ...a, note: a.note + ` · Multiattack: ${half(L)}` })) }) },
  "Summon Construct": { base: 4, label: "Construct Spirit", short: "Construct", icon: "🗿", opts: ["Clay", "Metal", "Stone"],
    stat: (L, m, atk, dc) => ({ type: "Medium Construct", ac: 13 + L, hpMax: 40 + 15 * (L - 4), speed: "30 ft", ab: abl([18, 10, 18, 14, 11, 5]), senses: "Darkvision 60 ft", extra: "Resistance to Poison; immune to Charmed, Exhaustion, Frightened, Paralyzed, Poisoned",
      traits: m === "Metal" ? [["Heated Body", "A creature that hits it with a melee attack or starts its turn grappling it takes 1d10 Fire damage."]] : m === "Stone" ? [["Stony Lethargy", `A creature starting its turn within 10 ft makes a DC ${dc} Wisdom save or can't make Opportunity Attacks and has half Speed until the start of its next turn.`]]
        : [["Berserk Lashing (Reaction)", "When a creature damages it: Slam that creature, or move up to half its Speed toward it without provoking Opportunity Attacks."]],
      actions: [{ name: "Slam", hit: atk, parts: [{ f: `1d8+${4 + L}`, type: "bludgeoning" }], note: `melee, reach 5 ft · Multiattack: ${half(L)}` }] }) },
  "Summon Elemental": { base: 4, label: "Elemental Spirit", short: "Elemental", icon: "🌪", opts: ["Air", "Earth", "Fire", "Water"],
    stat: (L, m, atk) => ({ type: "Medium Elemental", ac: 11 + L, hpMax: 50 + 10 * (L - 4), speed: "40 ft" + ({ Air: ", fly 40 ft (hover)", Earth: ", burrow 40 ft", Water: ", swim 40 ft" }[m] || ""), ab: abl([18, 15, 17, 4, 10, 16]), senses: "Darkvision 60 ft",
      extra: { Air: "Resistance to Lightning and Thunder", Earth: "Resistance to Piercing and Slashing", Water: "Resistance to Acid", Fire: "Immune to Fire" }[m] + "; immune to Poison; Exhaustion, Paralyzed, Petrified, Poisoned",
      traits: m === "Earth" ? [] : [["Amorphous Form", "Can move through a space as narrow as 1 inch without it counting as Difficult Terrain."]],
      actions: [{ name: "Slam", hit: atk, parts: [{ f: `1d10+${4 + L}`, type: { Air: "lightning", Earth: "bludgeoning", Fire: "fire", Water: "cold" }[m] }], note: `melee, reach 5 ft · Multiattack: ${half(L)}` }] }) },
  "Summon Celestial": { base: 5, label: "Celestial Spirit", short: "Celestial", icon: "😇", opts: ["Avenger", "Defender"],
    stat: (L, m, atk) => ({ type: "Large Celestial", ac: 11 + L + (m === "Defender" ? 2 : 0), hpMax: 40 + 10 * (L - 5), speed: "30 ft, fly 40 ft", ab: abl([16, 14, 16, 10, 14, 16]), senses: "Darkvision 60 ft", extra: "Resistance to Radiant; immune to Charmed, Frightened",
      traits: [["Healing Touch (1/Day)", `Touches another creature, which regains 2d8 + ${L} HP.`]],
      actions: [m === "Avenger" ? { name: "Radiant Bow", hit: atk, parts: [{ f: `2d6+${2 + L}`, type: "radiant" }], note: `ranged, 600 ft · Multiattack: ${half(L)}` }
        : { name: "Radiant Mace", hit: atk, parts: [{ f: `1d10+${3 + L}`, type: "radiant" }], note: `melee, reach 5 ft · it or a creature within 10 ft of the target gains 1d10 Temp HP · Multiattack: ${half(L)}` }] }) },
  "Summon Dragon": { base: 5, label: "Draconic Spirit", short: "Dragon", icon: "🐉", opts: ["Acid", "Cold", "Fire", "Lightning", "Poison"], optLabel: "Shared Resistance / breath",
    stat: (L, m, atk, dc) => ({ type: "Large Dragon", ac: 14 + L, hpMax: 50 + 10 * (L - 5), speed: "30 ft, fly 60 ft, swim 30 ft", ab: abl([19, 14, 17, 10, 14, 14]), senses: "Blindsight 30 ft, Darkvision 60 ft",
      extra: "Resistance to Acid, Cold, Fire, Lightning, Poison; immune to Charmed, Frightened, Poisoned",
      traits: [["Shared Resistances", `You have Resistance to ${m} damage while the spell lasts.`], ["Breath Weapon", `As part of its Multiattack: 30-ft Cone, DC ${dc} Dexterity save, 2d6 ${m} damage (half on a success).`]],
      actions: [{ name: "Rend", hit: atk, parts: [{ f: `1d6+${4 + L}`, type: "piercing" }], note: `melee, reach 10 ft · Multiattack: ${half(L)} Rends + Breath Weapon` }, { name: "Breath Weapon", save: `DC ${dc} Dex`, parts: [{ f: "2d6", type: m.toLowerCase() }], note: "30-ft Cone, half on a success" }] }) },
  "Summon Fiend": { base: 6, label: "Fiendish Spirit", short: "Fiend", icon: "😈", opts: ["Demon", "Devil", "Yugoloth"],
    stat: (L, m, atk, dc) => ({ type: "Large Fiend", ac: 12 + L, hpMax: ({ Demon: 50, Devil: 40, Yugoloth: 60 }[m]) + 15 * (L - 6), speed: "40 ft" + (m === "Demon" ? ", climb 40 ft" : m === "Devil" ? ", fly 60 ft" : ""), ab: abl([13, 16, 15, 10, 10, 16]), senses: "Darkvision 60 ft", extra: "Resistance to Fire; immune to Poison, Poisoned",
      traits: [["Magic Resistance", "Advantage on saving throws against spells and other magical effects."]].concat(m === "Demon" ? [["Death Throes", `When it drops to 0 HP or the spell ends: 10-ft Emanation, DC ${dc} Dexterity save, 2d10 + ${L} Fire damage (half on a success).`]] : m === "Devil" ? [["Devil's Sight", "Magical Darkness doesn't block its Darkvision."]] : []),
      actions: [m === "Demon" ? { name: "Bite", hit: atk, parts: [{ f: `1d12+${3 + L}`, type: "necrotic" }], note: "melee, reach 5 ft" } : m === "Devil" ? { name: "Fiery Strike", hit: atk, parts: [{ f: `2d6+${3 + L}`, type: "fire" }], note: "melee 5 ft or ranged 150 ft" }
        : { name: "Claws", hit: atk, parts: [{ f: `1d8+${3 + L}`, type: "slashing" }], note: "melee, reach 5 ft · afterwards it can teleport up to 30 ft" }].map(a => ({ ...a, note: a.note + ` · Multiattack: ${half(L)}` })) }) }
};
// each summoning spell can be "cast" like a buff: it stays on you (Concentration) and brings its creature along as a companion
const sumInfo = n => SUMMONS[n] || (typeof spellBaseOf === "function" ? SUMMONS[spellBaseOf(n)] : undefined);   // homebrew copies summon like the original
for (const [n, T] of Object.entries(SUMMONS)) BUFFS[n] = { min: 60, conc: true, summon: true, note: `Summons a ${T.label} — it appears as a companion bubble on your portrait.`, modes: Object.fromEntries(T.opts.map(o => [o, {}])) };
// companions that come from summoning spells you are concentrating on
function summonCompanions(c) {
  return (c.play?.buffs || []).filter(b => b.target === "self" && sumInfo(b.spell)).map(b => {
    const T = sumInfo(b.spell), key = "sum:" + b.id, st = (c.comps ||= {})[key] ||= {}, L = Math.max(T.base, b.lvl || T.base), m = b.mode || T.opts[0];
    const s = { ...T.stat(L, m, b.atk ?? 5, b.dc ?? 13), extra: T.stat(L, m, b.atk ?? 5, b.dc ?? 13).extra || "" };
    s.traits = (s.traits || []).concat([["Summoned", `Lasts while you concentrate (up to 1 hour). It shares your Initiative but takes its turn right after yours, obeys your commands and takes the Dodge action if you give none. It vanishes at 0 HP or when the spell ends.`]]);
    return { key, label: T.label + " (" + b.spell + ", level " + L + ")", icon: T.icon, st, s, name: "Summoned " + T.short + " (" + m + ")", summon: true };
  });
}
