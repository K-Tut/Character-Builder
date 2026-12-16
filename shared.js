"use strict";
/* ============ Shared character folders (password protected, in the GitHub repo) ============
   shared/index.json lists the folders: { "folders": [{ "name": "...", "file": "shared/xyz.enc" }] }
   Each .enc file holds { characters: [...] }, encrypted the same way as wiki.enc.
   The folder shows on the home screen; with the password you add your own copy of a character to this device. */
const Shared = {
  folders: [],
  pwKey(f) { return "sharedPw:" + f.file; },
  async check() {
    let idx;
    try { const r = await fetch("shared/index.json", { cache: "no-store" }); if (!r.ok) return; idx = await r.json(); } catch (e) { return; }
    this.folders = (idx.folders || []).filter(f => f && f.file).map(f => ({ name: f.name || f.file, file: f.file, state: "locked", chars: [] }));
    for (const f of this.folders) {
      try { const r = await fetch(f.file, { cache: "no-store" }); if (!r.ok) throw 0; f.enc = await r.json(); } catch (e) { f.state = "missing"; continue; }
      let pw = null; try { pw = localStorage.getItem(this.pwKey(f)); } catch (e) { }
      if (pw) { try { await this.unlock(f, pw, true); } catch (e) { } }
    }
  },
  async unlock(f, pw, remember) {
    const data = await WikiLock.decrypt(f.enc, pw);
    f.chars = (Array.isArray(data) ? data : data.characters || []).filter(c => c && c.levels && c.play);
    f.chars.forEach(c => { try { const x = JSON.parse(JSON.stringify(c)); migrate(x); c._summary = derive(x).summary; } catch (e) { } });
    f.state = "open";
    try { remember ? localStorage.setItem(this.pwKey(f), pw) : localStorage.removeItem(this.pwKey(f)); } catch (e) { }
  },
  lock(f) { f.state = "locked"; f.chars = []; try { localStorage.removeItem(this.pwKey(f)); } catch (e) { } },
  // copy a shared character onto this device (asks before replacing a copy that is already here)
  async add(c, ask = true) {
    const ex = await DB.getChar(c.id);
    if (ex && ask && !confirm(`${c.name} is already on this device. Replace it with the shared version? (Changes made on this device are lost.)`)) return false;
    if (ex && !ask) return false;
    const x = JSON.parse(JSON.stringify(c)); delete x._driveId; delete x._syncedAt; delete x._summary;
    if (ex) { x._driveId = ex._driveId; x._syncedAt = ex._syncedAt; }
    migrate(x); x._summary = derive(x).summary;
    await storeSaveChar(x); return true;
  }
};
function renderSharedFolders() {
  if (!Shared.folders.length) return "";
  const mine = new Set(S.chars.map(c => c.id));
  return Shared.folders.map((f, i) => {
    let body;
    if (f.state === "missing") body = `<p class="small muted">The folder file could not be loaded.</p>`;
    else if (f.state === "locked") body = `<div class="row"><input id="sharedPw${i}" type="password" placeholder="Password" autocomplete="current-password" data-enter="sharedUnlock" data-i="${i}">
      <label class="small"><input type="checkbox" id="sharedPwRem${i}" checked> remember on this device</label><button data-act="sharedUnlock" data-i="${i}">Open</button></div>`;
    else {
      const missing = f.chars.filter(c => !mine.has(c.id)).length;
      body = `<div class="chars" style="margin-top:8px">${f.chars.map(c => `
        <div class="card charcard" style="cursor:default">
          ${c.thumb ? `<img src="${c.thumb}">` : `<div class="ph">🛡</div>`}
          <div class="grow"><b>${esc(c.name)}</b><div class="muted small">${esc(c._summary || "")}</div>
            <div style="margin-top:6px">${mine.has(c.id) ? `<span class="chip">✓ on this device</span> <a href="#" class="small" data-act="sharedAdd" data-i="${i}" data-id="${esc(c.id)}">replace with shared version</a>` : `<button class="small" data-act="sharedAdd" data-i="${i}" data-id="${esc(c.id)}">+ Add to my characters</button>`}</div></div>
        </div>`).join("") || `<p class="muted small">This folder is empty.</p>`}</div>
        <div class="row" style="margin-top:8px">${missing > 1 ? `<button data-act="sharedAddAll" data-i="${i}">+ Add all ${missing}</button>` : ""}<a href="#" class="small right" data-act="sharedLock" data-i="${i}">Lock folder</a></div>`;
    }
    return `<div class="card"><h3 style="margin:0 0 6px">📁 ${esc(f.name)} ${f.state === "open" ? "" : '<span class="chip">🔒 password</span>'}</h3>
      <p class="small muted" style="margin:0 0 8px">Shared characters. Adding one puts your own copy on this device; changes you make stay on this device.</p>${body}</div>`;
  }).join("");
}
Object.assign(ACT, {
  sharedUnlock: async el => {
    const i = +el.dataset.i, f = Shared.folders[i], pw = $("#sharedPw" + i)?.value; if (!f) return; if (!pw) return toast("Enter the password");
    try { toast("Opening…"); await Shared.unlock(f, pw, $("#sharedPwRem" + i)?.checked); render(); toast("Folder opened"); }
    catch (e) { toast(e.message === "Wrong password" ? "Wrong password" : "Could not open: " + e.message); }
  },
  sharedLock: (el, e) => { e?.preventDefault(); const f = Shared.folders[+el.dataset.i]; if (f) Shared.lock(f); render(); },
  sharedAdd: async (el, e) => { e?.preventDefault();
    const f = Shared.folders[+el.dataset.i]; const c = f?.chars.find(x => x.id === el.dataset.id); if (!c) return;
    if (await Shared.add(c)) { await loadChars(); render(); toast(c.name + " added to your characters"); }
  },
  sharedAddAll: async el => {
    const f = Shared.folders[+el.dataset.i]; if (!f) return; let n = 0;
    for (const c of f.chars) if (await Shared.add(c, false)) n++;
    await loadChars(); render(); toast(`Added ${n} character${n === 1 ? "" : "s"}`);
  }
});
document.addEventListener("keydown", e => {
  const el = e.target; if (e.key !== "Enter" || !el.dataset?.enter) return;
  const fn = ACT[el.dataset.enter]; if (fn) { e.preventDefault(); fn(el, e); }
});

/* ---- direct link for players: …/?folder=fantasy-grounds-characters
   opens a password box right away; after the password the folder's characters are added to this device */
function sharedLinkFolder() { const m = location.search.match(/[?&]folder=([^&#]+)/) || location.hash.match(/folder=([^&]+)/); if (!m) return null;
  const id = decodeURIComponent(m[1]).toLowerCase(); return Shared.folders.findIndex(f => f.file.toLowerCase().includes(id)); }
async function sharedLinkStart() {
  const i = sharedLinkFolder(); if (i == null) return; if (i < 0) return toast("This shared folder was not found");
  const f = Shared.folders[i];
  if (f.state === "open") return sharedLinkAddAll(i);
  openModal({ type: "info", title: "📁 " + f.name, sub: "Enter the password your DM gave you",
    html: `<div class="row" style="gap:8px;align-items:center"><input id="sharedLinkPw" type="password" placeholder="Password" autocomplete="current-password" data-enter="sharedLinkOpen" data-i="${i}" style="flex:1">
      <button data-act="sharedLinkOpen" data-i="${i}">Open</button></div><label class="small" style="display:block;margin-top:6px"><input type="checkbox" id="sharedLinkRem" checked> remember on this device</label>` });
  setTimeout(() => document.getElementById("sharedLinkPw")?.focus(), 100);
}
async function sharedLinkAddAll(i) {
  const f = Shared.folders[i]; let n = 0; for (const c of f.chars) if (await Shared.add(c, false)) n++;
  await loadChars(); if (S.modal) closeModal(); S.view = "home"; render();
  toast(n ? `${n} character${n === 1 ? "" : "s"} added — tap yours to play` : "The characters are already on this device");
  try { history.replaceState(null, "", location.pathname); } catch (e) { }   // so a reload doesn't ask again
}
Object.assign(ACT, {
  sharedLinkOpen: async el => { const i = +el.dataset.i, f = Shared.folders[i], pw = $("#sharedLinkPw")?.value; if (!pw) return toast("Enter the password");
    try { await Shared.unlock(f, pw, $("#sharedLinkRem")?.checked); await sharedLinkAddAll(i); }
    catch (e) { toast(e.message === "Wrong password" ? "Wrong password" : "Could not open: " + e.message); } }
});
