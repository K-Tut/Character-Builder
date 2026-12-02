"use strict";
/* ============ Screen effects for damage rolls ============
   Lightning crackles along the top edge, fire burns at the bottom, necrotic skulls rise like smoke,
   radiant light shines down from above … one effect per damage type in the roll. Tap-through (no clicks blocked). */
const FX = {
  on() { try { return localStorage.getItem("fx") !== "off"; } catch (e) { return true; } },
  set(v) { try { localStorage.setItem("fx", v ? "on" : "off"); } catch (e) { } },
  layer() {
    let l = document.getElementById("fxlayer");
    if (!l) { l = document.createElement("div"); l.id = "fxlayer"; document.body.appendChild(l); }
    return l;
  },
  // types: ["fire", "radiant", …]; delay so it hits when the dice land
  play(types, delay = 550) {
    if (!this.on() || !types || !types.length) return;
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const uniq = [...new Set(types.filter(t => this[t]))].slice(0, 3);
    if (!uniq.length) return;
    setTimeout(() => uniq.forEach(t => { const box = document.createElement("div"); box.className = "fx fx-" + t; this.layer().appendChild(box); this[t](box); setTimeout(() => box.remove(), 3400); }), delay);
  },
  shake() { const e = document.querySelector("#diceres .dicestage") || document.getElementById("main"); if (!e) return; e.classList.remove("fxshake"); void e.offsetWidth; e.classList.add("fxshake"); setTimeout(() => e.classList.remove("fxshake"), 700); },
  rnd(a, b) { return a + Math.random() * (b - a); },
  many(box, n, make) { for (let i = 0; i < n; i++) box.insertAdjacentHTML("beforeend", make(i)); },

  // ---- elemental ----
  // lightning: one or two real-looking bolts from the top of the screen down (midpoint displacement + forks), flickering, with a sky flash
  lightning(box) {
    const W = innerWidth, H = innerHeight, R = (a, b) => this.rnd(a, b);
    const seg = (x1, y1, x2, y2, d, out) => {   // jagged line between two points
      if (d <= 0) { out.push([x2, y2]); return; }
      const mx = (x1 + x2) / 2 + R(-1, 1) * Math.hypot(x2 - x1, y2 - y1) * 0.22, my = (y1 + y2) / 2 + R(-0.05, 0.05) * (y2 - y1);
      seg(x1, y1, mx, my, d - 1, out); seg(mx, my, x2, y2, d - 1, out);
    };
    const line = (x1, y1, x2, y2, d) => { const p = [[x1, y1]]; seg(x1, y1, x2, y2, d, p); return p; };
    const path = p => "M" + p.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join(" L");
    const bolt = (x0, delay) => {
      const x1 = x0 + R(-0.25, 0.25) * W, y1 = H * R(0.55, 0.9), main = line(x0, -10, x1, y1, 7);
      let forks = "";
      for (let k = 0; k < 6; k++) { const a = main[Math.floor(R(0.1, 0.7) * main.length)], len = R(0.12, 0.3) * H, dir = Math.sign(R(-1, 1)) || 1;
        const f = line(a[0], a[1], a[0] + dir * R(0.3, 0.9) * len, a[1] + len * R(0.6, 1), 5);
        forks += `<path class="glow" d="${path(f)}" style="stroke-width:7"/><path class="core" d="${path(f)}" style="stroke-width:${R(0.8, 1.6).toFixed(1)};opacity:.85"/>`;
        if (R(0, 1) < 0.5) { const b = f[Math.floor(R(0.3, 0.8) * f.length)], g = line(b[0], b[1], b[0] + dir * R(10, 60), b[1] + R(30, 90), 4); forks += `<path class="core" d="${path(g)}" style="stroke-width:.8;opacity:.6"/>`; } }
      const d = path(main);
      return `<g class="bolt" style="animation-delay:${delay}s"><path class="glow" d="${d}"/><path class="mid" d="${d}"/><path class="core" d="${d}"/>${forks}</g>`;
    };
    const x = R(0.2, 0.8) * W, two = R(0, 1) < 0.6;
    box.innerHTML = `<div class="flash"></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bolt(x, 0)}${two ? bolt(x + (x > W / 2 ? -1 : 1) * R(0.2, 0.4) * W, 0.45) : ""}</svg>`;
  },
  fire(box) {
    this.many(box, 34, i => `<span class="flame" style="left:${(i / 34 * 104 - 2).toFixed(1)}%;--s:${this.rnd(0.6, 1.4).toFixed(2)};animation-delay:${this.rnd(0, 0.5).toFixed(2)}s;animation-duration:${this.rnd(0.7, 1.2).toFixed(2)}s"></span>`);
    this.many(box, 14, () => `<span class="ember" style="left:${this.rnd(0, 100).toFixed(1)}%;animation-delay:${this.rnd(0, 1).toFixed(2)}s;--dx:${this.rnd(-40, 40).toFixed(0)}px"></span>`);
    box.insertAdjacentHTML("afterbegin", `<div class="heat"></div>`);
  },
  necrotic(box) {
    box.insertAdjacentHTML("beforeend", `<div class="gloom"></div>`);
    this.many(box, 16, () => `<span class="smoke" style="left:${this.rnd(-5, 95).toFixed(1)}%;animation-delay:${this.rnd(0, 0.9).toFixed(2)}s;--dx:${this.rnd(-60, 60).toFixed(0)}px"></span>`);
    this.many(box, 9, () => `<span class="skull" style="left:${this.rnd(3, 88).toFixed(1)}%;font-size:${this.rnd(26, 54).toFixed(0)}px;animation-delay:${this.rnd(0, 1).toFixed(2)}s;--dx:${this.rnd(-50, 50).toFixed(0)}px;--r:${this.rnd(-25, 25).toFixed(0)}deg">💀</span>`);
  },
  radiant(box) {
    box.innerHTML = `<div class="halo"></div>${[...Array(9)].map((_, i) => `<span class="ray" style="left:${(8 + i * 10.5 + this.rnd(-3, 3)).toFixed(1)}%;--r:${((i - 4) * 7 + this.rnd(-3, 3)).toFixed(0)}deg;width:${this.rnd(28, 70).toFixed(0)}px;animation-delay:${this.rnd(0, 0.35).toFixed(2)}s"></span>`).join("")}`;
    this.many(box, 18, () => `<span class="mote" style="left:${this.rnd(5, 95).toFixed(1)}%;animation-delay:${this.rnd(0.2, 1.2).toFixed(2)}s"></span>`);
  },
  cold(box) {
    box.innerHTML = `<div class="frost"></div>`;
    this.many(box, 22, () => `<span class="flake" style="left:${this.rnd(0, 100).toFixed(1)}%;font-size:${this.rnd(12, 26).toFixed(0)}px;animation-delay:${this.rnd(0, 1).toFixed(2)}s;--dx:${this.rnd(-40, 40).toFixed(0)}px">❄</span>`);
  },
  // acid: a splash in the middle of the screen eats a ragged hole outwards (black underneath), fizzing along the edge
  acid(box) {
    const W = innerWidth, H = innerHeight, R = (a, b) => this.rnd(a, b), id = "acidf" + Math.floor(R(0, 1e6));
    const x = W / 2, y = H / 2, r = Math.min(W, H) * 0.42;
    const fizz = Array.from({ length: 26 }, (_, k) => { const a = (k / 26) * 6.283 + R(-0.1, 0.1), t = R(0.55, 1), rr = r * R(0.95, 1.18);
      return `<circle class="fizz" cx="${(x + Math.cos(a) * rr).toFixed(0)}" cy="${(y + Math.sin(a) * rr).toFixed(0)}" r="${R(2, 5).toFixed(1)}" style="animation-delay:${(t * 2).toFixed(2)}s"/>`; }).join("");
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>
      <filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="4" seed="${Math.floor(R(1, 99))}"/><feDisplacementMap in="SourceGraphic" scale="70" xChannelSelector="R" yChannelSelector="G"/></filter>
      <filter id="${id}g" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter></defs>
      <g class="spot" filter="url(#${id})">
        <circle class="rim" cx="${x}" cy="${y}" r="${(r + 12).toFixed(0)}" filter="url(#${id}g)"/>
        <circle class="burn" cx="${x}" cy="${y}" r="${(r + 5).toFixed(0)}"/>
        <circle class="hole" cx="${x}" cy="${y}" r="${r.toFixed(0)}"/></g>${fizz}</svg>`;
  },
  poison(box) {
    box.insertAdjacentHTML("beforeend", `<div class="miasma"></div>`);
    this.many(box, 22, () => `<span class="bubble" style="left:${this.rnd(0, 100).toFixed(1)}%;--z:${this.rnd(8, 26).toFixed(0)}px;animation-delay:${this.rnd(0, 1.1).toFixed(2)}s;--dx:${this.rnd(-30, 30).toFixed(0)}px"></span>`);
  },
  thunder(box) {
    box.innerHTML = `<span class="wave"></span><span class="wave" style="animation-delay:.18s"></span><span class="wave" style="animation-delay:.36s"></span>`;
    this.shake();
  },
  // force: a ripple that really bends the screen — an SVG displacement filter on the whole page, its map redrawn every frame
  force(box) {
    box.innerHTML = `<div class="shock"></div>`;
    this.ripple(2900, box.firstChild);
  },
  ripple(ms, band0) {
    const root = document.documentElement, W = innerWidth, H = innerHeight, cw = 140, ch = Math.round(cw * H / W);
    let svg = document.getElementById("fxdistsvg");
    if (!svg) { document.body.insertAdjacentHTML("beforeend", `<svg id="fxdistsvg" width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true"><filter id="fxdist" filterUnits="userSpaceOnUse" x="-50" y="-50" width="99999" height="99999" color-interpolation-filters="sRGB"><feImage id="fxdistimg" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" id="fxdistmap" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`); svg = document.getElementById("fxdistsvg"); }
    const img = document.getElementById("fxdistimg"), map = document.getElementById("fxdistmap");
    const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; const g = cv.getContext("2d"), id = g.createImageData(cw, ch), px = id.data;
    const sx = scrollX, sy = scrollY; ["x", "y"].forEach((k, n) => img.setAttribute(k, n ? sy : sx)); img.setAttribute("width", W); img.setAttribute("height", H);
    const maxR = Math.hypot(W, H) / 2 + 80, band = 38, t0 = performance.now(), k = W / cw;
    const frame = now => {
      const t = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - t, 1.6), rr = e * maxR, amp = Math.min(1, t * 8) * (1 - t);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const dx = (x + 0.5) * k - W / 2, dy = (y + 0.5) * k - H / 2, d = Math.hypot(dx, dy) || 1, u = (d - rr) / band;
        const p = Math.abs(u) > 3 ? 0 : -u * Math.exp(-u * u) * 2.33, o = (y * cw + x) * 4;
        px[o] = 128 + 127 * p * dx / d; px[o + 1] = 128 + 127 * p * dy / d; px[o + 2] = 128; px[o + 3] = 255;
      }
      if (band0) band0.style.setProperty("--r", rr.toFixed(0) + "px"); g.putImageData(id, 0, 0); img.setAttribute("href", cv.toDataURL()); map.setAttribute("scale", (20 * amp).toFixed(1));
      if (t < 1) requestAnimationFrame(frame); else done();
    };
    // the page's own background behind the bent edges (otherwise white shows through)
    const bg0 = root.style.backgroundColor, done = () => { root.style.filter = ""; root.style.backgroundColor = bg0; };
    root.style.backgroundColor = getComputedStyle(document.body).backgroundColor;
    root.style.filter = "url(#fxdist)"; requestAnimationFrame(frame);
    setTimeout(done, ms + 400);
  },
  psychic(box) { box.innerHTML = `<div class="pedge"></div><span class="pring"></span><span class="pring" style="animation-delay:.25s"></span><span class="pring" style="animation-delay:.5s"></span>`; }
  // weapon types (slashing, piercing, bludgeoning) have no effect on purpose
};
