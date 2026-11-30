"use strict";
/* ============ SHOP: buy mundane equipment with your coins ============ */
const SHOP_CATS = ["Weapons", "Armor", "Adventuring Gear", "Tools", "Mounts & Vehicles", "Trinkets", "★ Own items"];
// your own items (saved on this device; a character that has one carries its picture and text, so it travels with exports)
function customShopItems() { return (S.customItems || []).map(ci => ({ id: "u:" + ci.id, name: ci.name, cat: "★ Own items", sub: "★ Own items", cost: Math.round((+ci.gp || 0) * 100), kind: "item", custom: ci, alsoCat: isAmmoKind(ci.base) ? "Adventuring Gear" : "", bundle: isAmmoKind(ci.base) ? +ci.bundle || 1 : 0, invName: ci.name,
  info: [isAmmoKind(ci.base) ? "special " + ci.base : ci.base && "based on " + ci.base, ci.amagic && "counts as magical", +ci.magic ? "+" + ci.magic : "", ci.extra && "+" + ci.extra, ci.cond?.dice && "+" + ci.cond.dice + " " + (ci.cond.note ? "when " + ci.cond.note : "") + (+ci.cond.uses ? ` (${ci.cond.uses}×/Long Rest)` : ""), ci.freeSpell && ci.freeSpell + " 1×/Long Rest", ...(ci.effects || []).map(fxLabel)].filter(Boolean).join(" · ") })); }
async function saveCustomItems() { await DB.set("customItems", S.customItems || []); S.ui.shopCache = null; }
// pull own items out of an imported character into this device's shop
async function mergeCustomItems(c) {
  let changed = false; S.customItems ||= [];
  for (const it of (c.items || []).concat((c.weapons || []).filter(w => w.custom))) if (it.custom && it.name && !S.customItems.some(x => norm(x.name) === norm(it.name))) {
    S.customItems.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: it.name, gp: it.gp || 0, desc: it.desc || "", img: it.img || "", note: it.note || "",
      base: it.ammo || (it.base && it.custom && c.weapons.includes(it) ? it.base : ""), magic: it.magic || 0, extra: it.extra || it.ammoFx?.extra || "", cond: it.cond || it.ammoFx?.cond || null, freeSpell: it.freeSpell || "",
      amagic: !!it.ammoFx?.magic, bundle: it.ammo ? 20 : 0, effects: clone(it.effects || []) }); changed = true; }
  if (changed) await saveCustomItems();
}
function resizeImage(file, max = 320) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onerror = rej; r.onload = () => { const img = new Image(); img.onerror = rej; img.onload = () => {
    const s = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement("canvas"); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); res(cv.toDataURL("image/jpeg", 0.82)); }; img.src = r.result; }; r.readAsDataURL(file); });
}
function ciForm() {
  const e = S.modal.edit;
  return `<div class="ciform"><h3 style="margin-top:4px">${e.id ? "Edit item" : "New item"}</h3>
    <div class="row" style="align-items:flex-start">
      <label class="ciimg">${e.img ? `<img src="${e.img}">` : `<span>📷<br><small>add picture</small></span>`}<input type="file" accept="image/*" data-act="ciImg" hidden></label>
      <div class="grow" style="display:grid;gap:6px">
        <input id="ci_name" placeholder="Item name" value="${esc(e.name || "")}">
        <div class="row small"><label>Price <input id="ci_gp" type="number" min="0" step="0.01" value="${+e.gp || 0}" style="width:80px"> gp</label><input id="ci_note" placeholder="Short note (e.g. rare, attunement)" value="${esc(e.note || "")}" style="flex:1;min-width:120px"></div>
      </div></div>
    <div class="cimagic">
      <label class="small">Based on <select id="ci_base" data-act="ciBase"><option value="">— a plain item —</option><optgroup label="Weapons">${WEAPONS.filter(w => w.cat !== "unarmed").map(w => `<option ${e.base === w.name ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</optgroup>
        <optgroup label="Special ammunition">${AMMO_KINDS.map(k => `<option value="${k}" ${e.base === k ? "selected" : ""}>${k} (special)</option>`).join("")}</optgroup></select></label>
      ${isAmmoKind(e.base) ? `<p class="small muted" style="margin:2px 0">Special ammunition shows up in the attack roll of every weapon that shoots ${esc(e.base)} — pick it there and one is used up.</p>
      <div class="row small"><label>Comes in packs of <input id="ci_bundle" type="number" min="1" value="${+e.bundle || 20}" style="width:64px"></label>
        <label><input type="checkbox" id="ci_amagic" ${e.amagic ? "checked" : ""}> counts as magical</label></div>
      <div class="row small"><label class="grow">Extra damage on every hit <input id="ci_extra" value="${esc(e.extra || "")}" placeholder="e.g. 1d4 fire"></label></div>
      <div class="row small"><label class="grow">Extra damage only sometimes <input id="ci_cdice" value="${esc(e.cond?.dice || "")}" placeholder="e.g. 1d6 radiant" style="width:140px"></label>
        <label class="grow">when… <input id="ci_cnote" value="${esc(e.cond?.note || "")}" placeholder="e.g. the target is Undead"></label></div>`
      : e.base ? `<div class="row small"><label>Magic bonus <select id="ci_magic">${[0, 1, 2, 3].map(n => `<option value="${n}" ${+e.magic === n ? "selected" : ""}>${n ? "+" + n : "none"}</option>`).join("")}</select></label>
        <label class="grow">Extra damage on every hit <input id="ci_extra" value="${esc(e.extra || "")}" placeholder="e.g. 1d6 fire"></label></div>
      <div class="row small"><label class="grow">Extra damage only sometimes <input id="ci_cdice" value="${esc(e.cond?.dice || "")}" placeholder="e.g. 1d8 radiant" style="width:140px"></label>
        <label class="grow">when… <input id="ci_cnote" value="${esc(e.cond?.note || "")}" placeholder="e.g. the target is Undead (silvered bolts)"></label>
        <label>uses per Long Rest <input id="ci_cuses" type="number" min="0" value="${+e.cond?.uses || ""}" placeholder="∞" style="width:56px"></label></div>` : ""}
      ${isAmmoKind(e.base) || (!e.base && !e.freeSpell) ? "" : `<div class="row small"><label class="grow">Spell it can cast once per Long Rest (no slot) <input id="ci_spell" list="ci_spells" value="${esc(e.freeSpell || "")}" placeholder="e.g. Divine Smite"></label></div>
      <datalist id="ci_spells">${(S.idx.spellList || []).filter(s => s.level > 0).slice(0, 600).map(s => `<option>${esc(s.name)}</option>`).join("")}<option>Divine Smite</option></datalist>`}
    </div>
    ${isAmmoKind(e.base) ? "" : fxEditor(e)}
    <textarea id="ci_desc" placeholder="Description — what does it do?" style="margin-top:8px;min-height:110px">${esc(e.desc || "")}</textarea>
    ${e.img ? `<a href="#" class="small" data-act="ciImgDel">remove picture</a>` : ""}
    <div class="row" style="margin-top:8px">${e.id ? `<button class="ghost small" data-act="ciDel">🗑 Delete item</button>` : ""}<span class="grow"></span><button class="ghost" data-act="ciCancel">Cancel</button><button data-act="ciSave">Save item</button></div></div>`;
}
function readCiForm() { const e = S.modal.edit, v = id => document.getElementById(id); if (!v("ci_name")) return; e.name = v("ci_name").value; e.gp = +v("ci_gp").value || 0; e.note = v("ci_note").value; e.desc = v("ci_desc").value;
  e.base = v("ci_base")?.value || ""; e.freeSpell = (v("ci_spell")?.value || "").trim();
  if (isAmmoKind(e.base)) e.freeSpell = "";
  if (v("ci_extra")) { e.extra = v("ci_extra").value.trim(); const cd = v("ci_cdice").value.trim(); e.cond = cd ? { dice: cd, note: v("ci_cnote").value.trim(), uses: +(v("ci_cuses")?.value) || 0 } : null; }
  if (v("ci_magic")) e.magic = +v("ci_magic").value || 0;
  if (v("ci_bundle")) { e.bundle = Math.max(1, +v("ci_bundle").value || 1); e.amagic = v("ci_amagic").checked; } }
/* ---- ammunition: ranged weapons use arrows / bolts …; special ammo (own items) can be picked in the attack roll ---- */
const AMMO_KINDS = ["Arrows", "Bolts", "Sling Bullets", "Firearm Bullets", "Blowgun Needles"];
function isAmmoKind(k) { return AMMO_KINDS.includes(k); }
function ammoKindFor(base) { const n = (base || "").toLowerCase();
  return /bow$/.test(n) && !/crossbow/.test(n) ? "Arrows" : /crossbow/.test(n) ? "Bolts" : /sling/.test(n) ? "Sling Bullets" : /musket|pistol|rifle|firearm/.test(n) ? "Firearm Bullets" : /blowgun/.test(n) ? "Blowgun Needles" : ""; }
// what this character has for that weapon: [{i, name, qty, special, fx}]
function ammoFor(c, kind) { if (!kind) return [];
  const k = norm(kind), short = norm(kind.split(" ").pop());
  return (c.items || []).map((it, i) => ({ it, i })).filter(({ it }) => it.ammo ? norm(it.ammo) === k : !it.custom && (norm(it.name) === k || norm(it.name).endsWith(" " + short) || (k === "bolts" && norm(it.name) === "crossbow bolts")))
    .map(({ it, i }) => ({ i, name: it.name, qty: it.qty == null ? 1 : +it.qty || 0, special: !!it.ammo, fx: it.ammoFx || {} }))
    .sort((a, b) => a.special - b.special); }
// damage dialog additions for a chosen ammo
function ammoRiders(am) { const out = [], fx = am?.fx || {};
  const dice = (s, auto, note) => { const m = String(s || "").match(/(\d*)d(\d+)(\s*[+-]\s*\d+)?/); if (m) out.push({ name: am.name, n: +(m[1] || 1), s: +m[2], type: dtFrom(s) || "", auto, note }); };
  if (fx.extra) dice(fx.extra, true, "");
  if (fx.cond?.dice) dice(fx.cond.dice, false, fx.cond.note ? "when " + fx.cond.note : "");
  return out; }
function trinketList() {
  const out = [];
  for (const p of Object.values(S.wiki.pages || {})) for (const [t, txt] of p.sections || []) {
    if (!/trinket/i.test(t)) continue;
    txt.split("\n").forEach(l => { const m = l.match(/^\s*(\d{1,3})\s*\|\s*(.{6,})$/); if (m) out.push(m[2].trim()); });
  }
  return [...new Set(out)];
}
function shopAll() {
  if (S.ui.shopCache && S.ui.shopCache.w === S.wiki) return S.ui.shopCache.list;
  const list = shopCatalog().concat(customShopItems(), trinketList().map((t, i) => ({ id: "k:" + i, name: t, cat: "Trinkets", sub: "Trinkets (d100 table)", cost: 0, kind: "item", invName: "Trinket: " + t })));
  S.ui.shopCache = { w: S.wiki, list }; return list;
}
function walletCp(c) { const k = c.coins || {}; return (+k.cp || 0) + 10 * (+k.sp || 0) + 50 * (+k.ep || 0) + 100 * (+k.gp || 0) + 1000 * (+k.pp || 0); }
function shopDesc(it) {
  if (it.cat === "Trinkets") return "";
  if (it.custom) return it.custom.desc || "";
  const eq = (S.idx.pages.equipment || []).map(p => p.slug);
  const tries = [it.name, it.name.replace(/\s*\(.*\)$/, ""), it.name.split(":")[0], it.name.split(",")[0]];
  for (const t of tries) { const d = lookup(t, eq); if (d) return d; }
  return "";
}
function shopList() {
  const M = S.modal, q = norm(M.q || "");
  let list = shopAll();
  list = q ? list.filter(it => norm(it.name).includes(q) || norm(it.sub || "").includes(q)) : list.filter(it => it.cat === M.cat || it.alsoCat === M.cat);
  if (!q && M.cat === "Adventuring Gear") { const sp = list.filter(it => it.custom), rest = list.filter(it => !it.custom), at = rest.findIndex(it => it.sub !== "Ammunition"); rest.splice(at < 0 ? 0 : at, 0, ...sp); list = rest; }
  const own = !q && M.cat === "★ Own items";
  if (own && M.edit) return ciForm();
  const ownHead = own ? `<div class="row" style="margin:4px 0 8px"><span class="small muted grow">Your own items, with picture and description. A character who has one keeps its picture and text, also in exports.</span><button class="small" data-act="ciNew">＋ New item</button></div>` : "";
  if (!list.length) return own ? ownHead + `<p class="muted small">No own items yet.</p>` : M.cat === "Trinkets" && !q ? `<p class="muted small">No trinket table in the imported rules text. Update the rules text on the laptop to get it.</p>` : `<p class="muted">Nothing found.</p>`;
  let h = ownHead, lastHead = "";
  for (const it of list) {
    const head = it.custom && it.alsoCat && M.cat === it.alsoCat && !q ? "★ Special ammunition (own)" : (q ? it.cat + " · " : "") + (it.sub || it.cat);
    if (head !== lastHead) { h += `<div class="fphead">${esc(head)}</div>`; lastHead = head; }
    const n = M.cart[it.id] || 0, open = M.open[it.id];
    h += `<div class="shoprow ${n ? "on" : ""}"><div class="row" style="flex-wrap:nowrap;gap:8px">
      ${it.custom?.img ? `<img class="shopthumb" src="${it.custom.img}" alt="">` : ""}<a href="#" class="shopname" data-act="shopInfo" data-id="${esc(it.id)}">${open ? "▾" : "▸"} ${esc(it.name)}</a>
      <span class="price">${it.cost ? fmtCp(it.cost) : "—"}</span>
      <span class="qty"><button class="small ghost" data-act="shopAdd" data-id="${esc(it.id)}" data-d="-1" ${n ? "" : "disabled"}>−</button><b>${n}</b><button class="small ghost" data-act="shopAdd" data-id="${esc(it.id)}" data-d="1">+</button></span></div>
      ${open ? `<div class="desc optdesc">${it.custom?.img ? `<img src="${it.custom.img}" class="shopbig">` : ""}${it.custom?.note ? `<p><b>${esc(it.custom.note)}</b></p>` : ""}${it.info ? `<p><b>${esc(it.info)}</b></p>` : ""}${it.bundle > 1 ? `<p class="small muted">Adds ${it.bundle} ${esc(it.invName)} to your items.</p>` : ""}${para(shopDesc(it)) || (it.info ? "" : '<span class="muted small">No description in the imported rules text.</span>')}${it.custom ? `<button class="small ghost" data-act="ciEdit" data-id="${esc(it.custom.id)}">✎ Edit</button>` : ""}</div>` : ""}</div>`;
  }
  return h;
}
function mShop() {
  const M = S.modal, c = S.char, all = shopAll();
  const items = Object.entries(M.cart).filter(([id, n]) => n > 0).map(([id, n]) => ({ it: all.find(x => x.id === id), n })).filter(x => x.it);
  const total = items.reduce((t, x) => t + x.it.cost * x.n, 0), wallet = walletCp(c);
  const short = !M.free && total > wallet;
  return `<h2 style="margin-bottom:6px">🛒 Shop</h2>
    <div class="row small muted" style="margin-bottom:8px">You have <b style="color:var(--ink)">${fmtCp(wallet)}</b> ${(+c.coins.pp || 0) || (+c.coins.ep || 0) ? `(incl. ${+c.coins.pp || 0} pp, ${+c.coins.ep || 0} ep)` : ""}</div>
    <input id="shopq" placeholder="🔍 Search all items…" value="${esc(M.q || "")}" data-act-input="shopq" style="width:100%;margin-bottom:8px">
    <div class="subtabs" style="margin-bottom:4px">${SHOP_CATS.map(k => `<button class="${!M.q && M.cat === k ? "on" : ""}" data-act="shopCat" data-k="${k}">${k}</button>`).join("")}</div>
    ${M.cat === "Trinkets" && !M.q && trinketList().length ? `<button class="small ghost" data-act="shopTrinket" style="margin-bottom:6px">🎲 Random trinket</button>` : ""}
    <div id="shoplist" class="shoplist" data-sk="shop">${shopList()}</div>
    <div class="foot" style="flex-wrap:wrap">
      <div style="flex:1;min-width:200px" class="small">${items.length ? items.map(x => `<span class="chip acc">${x.n}× ${esc(x.it.name.length > 28 ? x.it.name.slice(0, 26) + "…" : x.it.name)} <a href="#" data-act="shopAdd" data-id="${esc(x.it.id)}" data-d="-999">✕</a></span>`).join("") : '<span class="muted">Cart is empty</span>'}
        <div style="margin-top:4px"><b>Total: ${fmtCp(total)}</b>${short ? ' <span class="warn">— not enough money</span>' : ""} <label style="margin-left:8px"><input type="checkbox" data-act="shopFree" ${M.free ? "checked" : ""}> free (loot / gift)</label></div></div>
      <button class="ghost" data-act="modalClose">Close</button><button data-act="shopBuy" ${!items.length || short ? "disabled" : ""}>${M.free ? "Add to items" : "Buy"}</button></div>`;
}
function pay(c, cost) {
  let rem = walletCp(c) - cost; if (rem < 0) return false;
  const pp = Math.min(+c.coins.pp || 0, Math.floor(rem / 1000)); rem -= pp * 1000;
  const ep = Math.min(+c.coins.ep || 0, Math.floor(rem / 50)); rem -= ep * 50;
  c.coins = { pp, ep, gp: Math.floor(rem / 100), sp: Math.floor((rem % 100) / 10), cp: rem % 10 };
  return true;
}
function addInventory(c, it, n) {
  if (it.kind === "weapon") { for (let i = 0; i < n; i++) c.weapons.push({ name: it.name, base: it.name, magic: 0 }); return; }
  if (it.kind === "armor" && !c.armor) { c.armor = it.armorKey; n--; }
  if (it.kind === "shield" && !c.shield) { c.shield = true; n--; }
  if (n <= 0) return;
  if (it.custom && isAmmoKind(it.custom.base)) { const ci = it.custom, q = n * (+ci.bundle || 1), ex = c.items.find(x => x.ammo && norm(x.name) === norm(ci.name));
    const fx = { magic: !!ci.amagic, extra: ci.extra || "", cond: ci.cond || null };
    if (ex) { ex.qty = (+ex.qty || 0) + q; ex.ammoFx = fx; } else c.items.push({ name: ci.name, qty: q, note: ci.note || "", desc: ci.desc || "", img: ci.img || "", gp: +ci.gp || 0, custom: true, ammo: ci.base, ammoFx: fx }); return; }
  if (it.custom && it.custom.base) { const ci = it.custom;   // own weapon: goes to Attacks with its extras
    for (let i = 0; i < n; i++) c.weapons.push({ name: ci.name, base: ci.base, magic: +ci.magic || 0, extra: ci.extra || "", cond: ci.cond || null, freeSpell: ci.freeSpell || "", custom: true, desc: ci.desc || "", img: ci.img || "", note: ci.note || "", gp: +ci.gp || 0, effects: clone(ci.effects || []) }); return; }
  if (it.custom) { const ci = it.custom, ex = c.items.find(x => x.custom && norm(x.name) === norm(ci.name));
    if (ex) ex.qty = (+ex.qty || 1) + n; else c.items.push({ name: ci.name, qty: n, note: ci.note || "", desc: ci.desc || "", img: ci.img || "", gp: +ci.gp || 0, custom: true, freeSpell: ci.freeSpell || "", effects: clone(ci.effects || []) }); return; }
  const name = it.invName || it.name, qty = n * (it.bundle || 1);
  const ex = c.items.find(x => (x.name || "").toLowerCase() === name.toLowerCase());
  if (ex) ex.qty = (+ex.qty || 1) + qty; else c.items.push({ name, qty, note: "" });
}
Object.assign(ACT, {
  shopOpen: () => { openModal({ type: "shop", cart: {}, cat: "Weapons", q: "", open: {}, free: false }); },
  shopCat: el => { S.modal.cat = el.dataset.k; S.modal.q = ""; renderModal(); const l = $("#shoplist"); if (l) l.scrollTop = 0; },
  shopInfo: el => { const o = S.modal.open; o[el.dataset.id] = !o[el.dataset.id]; renderModal(); },
  shopAdd: el => { const M = S.modal, id = el.dataset.id; M.cart[id] = Math.max(0, (M.cart[id] || 0) + +el.dataset.d); renderModal(); },
  shopTrinket: () => { const t = trinketList(); if (!t.length) return; const i = rollDie(t.length) - 1; S.modal.cart["k:" + i] = (S.modal.cart["k:" + i] || 0) + 1; S.modal.open["k:" + i] = true; renderModal(); },
  shopBuy: () => {
    const M = S.modal, c = S.char, all = shopAll();
    const items = Object.entries(M.cart).filter(([id, n]) => n > 0).map(([id, n]) => ({ it: all.find(x => x.id === id), n })).filter(x => x.it);
    const total = items.reduce((t, x) => t + x.it.cost * x.n, 0);
    if (!M.free && !pay(c, total)) return toast("Not enough money");
    items.forEach(x => addInventory(c, x.it, x.n));
    closeModal(); save(); render(); toast(M.free ? "Added to your items" : `Bought for ${fmtCp(total)}`);
  }
});
Object.assign(CHG, { shopFree: el => { S.modal.free = el.checked; },
  ciBase: () => { readCiForm(); renderModal(); },
  ciImg: async el => { readCiForm(); const f = el.files[0]; if (!f) return; try { S.modal.edit.img = await resizeImage(f); } catch (e) { toast("Could not read that picture"); } renderModal(); } });
Object.assign(ACT, {
  ciNew: () => { S.modal.edit = { name: "", gp: 0, desc: "", img: "", note: "", effects: [] }; S.modal.fxNew = null; S.modal.editOldName = ""; renderModal(); },
  ciEdit: el => { const ci = (S.customItems || []).find(x => x.id === el.dataset.id); if (ci) { S.modal.cat = "★ Own items"; S.modal.q = ""; S.modal.edit = clone(ci); S.modal.editOldName = ci.name; S.modal.fxNew = null; renderModal(); } },
  ciCancel: () => { S.modal.edit = null; renderModal(); },
  ciImgDel: (el, e) => { e.preventDefault(); readCiForm(); S.modal.edit.img = ""; renderModal(); },
  ciSave: async () => { readCiForm(); const e = S.modal.edit; if (!e.name.trim()) return toast("Give the item a name");
    S.customItems ||= []; if (e.id) { const i = S.customItems.findIndex(x => x.id === e.id); if (i >= 0) S.customItems[i] = { ...e }; }
    else S.customItems.push({ ...e, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) });
    // characters that already own it get the new version (name, extras, effects)
    if (S.char && e.id) { const old = (S.char.items || []).concat(S.char.weapons || []).filter(x => x.custom && (norm(x.name) === norm(S.modal.editOldName || e.name)));
      old.forEach(x => { x.name = e.name; x.desc = e.desc || ""; x.note = e.note || ""; x.img = e.img || ""; x.effects = clone(e.effects || []); x.freeSpell = e.freeSpell || "";
        if (x.base && !x.ammo) { x.magic = +e.magic || 0; x.extra = e.extra || ""; x.cond = e.cond || null; } if (x.ammo) x.ammoFx = { magic: !!e.amagic, extra: e.extra || "", cond: e.cond || null }; });
      if (old.length) { save(); render(); } }
    await saveCustomItems(); S.modal.edit = null; S.modal.fxNew = null; renderModal(); toast("Item saved"); },
  ciDel: async () => { const e = S.modal.edit; if (!confirm(`Delete "${e.name}" from your own items? Characters who already have it keep theirs.`)) return;
    S.customItems = (S.customItems || []).filter(x => x.id !== e.id); await saveCustomItems(); S.modal.edit = null; renderModal(); }
});
document.addEventListener("input", e => {
  if (e.target.dataset.actInput === "shopq" && S.modal?.type === "shop") { S.modal.q = e.target.value; const l = $("#shoplist"); if (l) { l.innerHTML = shopList(); l.scrollTop = 0; } }
});
