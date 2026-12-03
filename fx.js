"use strict";
/* ============ Screen effects for damage rolls ============
   Lightning crackles along the top edge, fire burns at the bottom, necrotic skulls rise like smoke,
   radiant light shines down from above … one effect per damage type in the roll. Tap-through (no clicks blocked). */
const FX = {
  on() { try { return localStorage.getItem("fx") !== "off"; } catch (e) { return true; } },
  set(v) { try { localStorage.setItem("fx", v ? "on" : "off"); } catch (e) { } },
  layer(low) {   // low: below the dice result (acid eats the page, not the dice)
    const idn = low ? "fxlayerlow" : "fxlayer"; let l = document.getElementById(idn);
    if (!l) { l = document.createElement("div"); l.id = idn; document.body.appendChild(l); }
    return l;
  },
  LOW: ["acid"],
  // types: ["fire", "radiant", …]; delay so it hits when the dice land
  play(types, delay = 550) {
    if (!this.on() || !types || !types.length) return;
    if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const uniq = [...new Set(types.filter(t => this[t]))].slice(0, 3);
    if (!uniq.length) return;
    setTimeout(() => uniq.forEach(t => { const box = document.createElement("div"); box.className = "fx fx-" + t; this.layer(this.LOW.includes(t)).appendChild(box); this[t](box); setTimeout(() => box.remove(), 3400); }), delay);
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
  // smooth value noise (0…1) + fractal sum; used by acid and fire
  noise(seed = Math.floor(Math.random() * 1e9)) {
    const h = (i, j) => { let x = Math.imul(i, 374761393) + Math.imul(j, 668265263) + seed | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
    const sm = t => t * t * (3 - 2 * t);
    const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi), a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
    return (x, y, oct = 4) => { let s = 0, amp = 0.5, f = 1, tot = 0; for (let o = 0; o < oct; o++) { s += amp * n(x * f, y * f); tot += amp; amp *= 0.5; f *= 2.03; } return s / tot; };
  },
  // run a canvas animation until ms are over or the box is removed; draw(t 0…1, dt seconds, time seconds)
  animate(box, ms, draw) {
    const t0 = performance.now(); let last = t0;
    const frame = now => { if (!box.isConnected) return; const t = Math.min(1, (now - t0) / ms); draw(t, Math.min(0.05, (now - last) / 1000), (now - t0) / 1000); last = now; if (t < 1) requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  },
  // fire: a wall of real flames rises from the bottom edge — hundreds of glowing particles that cool from white to red as they climb,
  // licking up in tongues, with sparks, a bit of smoke and the page shimmering in the heat
  fire(box) {
    const W = innerWidth, H = innerHeight, R = (a, b) => this.rnd(a, b), nz = this.noise();
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H; box.appendChild(cv); const g = cv.getContext("2d");
    const sc = Math.min(1.6, Math.max(0.7, Math.sqrt(W * H) / 1000));   // flame size follows the screen size
    // colour along the flame's life: white-hot → yellow → orange → red → ember
    const ramp = [[1, 255, 250, 225], [0.82, 255, 222, 100], [0.62, 255, 150, 32], [0.42, 238, 80, 12], [0.22, 150, 30, 6], [0, 50, 8, 0]];
    const col = t => { for (let i = 1; i < ramp.length; i++) if (t >= ramp[i][0]) { const [a0, ...c0] = ramp[i - 1], [a1, ...c1] = ramp[i], f = (t - a1) / (a0 - a1); return c1.map((v, k) => Math.round(v + (c0[k] - v) * f)); } return ramp[ramp.length - 1].slice(1); };
    const sprites = Array.from({ length: 24 }, (_, i) => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), [r, gg, b] = col(i / 23), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, `rgba(${r},${gg},${b},1)`); gr.addColorStop(0.35, `rgba(${r},${gg},${b},.55)`); gr.addColorStop(1, `rgba(${r},${gg},${b},0)`); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c; });
    const smokeS = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(40,30,28,.5)"); gr.addColorStop(1, "rgba(40,30,28,0)"); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return c; })();
    const env = t => t < 0.1 ? t / 0.1 : t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.4);   // grows, roars, dies down
    const flames = [], sparks = [], smoke = [];
    let carry = 0;
    this.animate(box, 3200, (t, dt, time) => {
      const e = env(t);
      // spawn: more flame where the moving noise says a tongue is
      carry += dt * W * 1.1 * e;
      while (carry >= 1) { carry--;
        const x = R(-20, W + 20), tongue = Math.pow(nz(x / 260, time * 1.6, 3), 1.6) * 2.2, life = R(0.45, 0.95) * (0.55 + tongue * 0.7) * (0.6 + 0.4 * e);
        flames.push({ x, y: H + R(5, 30), vx: R(-15, 15), vy: -R(200, 360) * sc * (0.55 + tongue * 0.75), life, age: 0, s: R(26, 56) * sc, ph: R(0, 6.28) });
        if (Math.random() < 0.06) sparks.push({ x, y: H - R(0, 40), vx: R(-40, 40), vy: -R(250, 520) * sc, life: R(0.9, 1.8), age: 0, ph: R(0, 6.28) });
        if (Math.random() < 0.04 && e > 0.5) smoke.push({ x, y: H - R(80, 200) * sc * (0.5 + tongue), vy: -R(50, 110), life: R(1.2, 2), age: 0, s: R(60, 120) * sc });
      }
      g.clearRect(0, 0, W, H);
      // hot glow along the bottom
      const gl = g.createLinearGradient(0, H, 0, H - H * 0.42); gl.addColorStop(0, `rgba(255,95,10,${0.5 * e})`); gl.addColorStop(0.5, `rgba(255,60,0,${0.16 * e})`); gl.addColorStop(1, "rgba(255,40,0,0)");
      g.globalCompositeOperation = "source-over"; g.fillStyle = gl; g.fillRect(0, H - H * 0.42, W, H * 0.42);
      for (let i = smoke.length - 1; i >= 0; i--) { const p = smoke[i]; p.age += dt; if (p.age > p.life) { smoke.splice(i, 1); continue; } const f = p.age / p.life; p.y += p.vy * dt; const z = p.s * (0.6 + f * 1.2);
        g.globalAlpha = Math.sin(Math.PI * f) * 0.5; g.drawImage(smokeS, p.x - z / 2, p.y - z / 2, z, z); }
      g.globalCompositeOperation = "lighter";
      for (let i = flames.length - 1; i >= 0; i--) { const p = flames[i]; p.age += dt; if (p.age > p.life) { flames.splice(i, 1); continue; }
        const f = p.age / p.life, heat = 1 - f;
        p.vx += Math.sin(time * 7 + p.ph + p.y * 0.012) * 260 * dt;   // flicker sideways
        p.vx += (nz(p.x / 300, p.y / 300 + time, 2) - 0.5) * 300 * dt;   // gusts
        p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 1 - 0.4 * dt;
        const z = p.s * (0.45 + heat * 0.9), sp = sprites[Math.max(0, Math.min(23, Math.round(heat * 23)))];
        g.globalAlpha = Math.min(1, heat * 1.6) * 0.5; g.drawImage(sp, p.x - z / 2, p.y - z * 0.6, z, z * 1.25); }
      for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.age += dt; if (p.age > p.life) { sparks.splice(i, 1); continue; }
        const f = p.age / p.life; p.vx += Math.sin(time * 5 + p.ph) * 120 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy *= 1 - 0.6 * dt;
        g.globalAlpha = (1 - f) * (0.6 + 0.4 * Math.sin(time * 30 + p.ph)); const z = 9 * sc; g.drawImage(sprites[19], p.x - z / 2, p.y - z / 2, z, z); }
      g.globalAlpha = 1;
    });
    // heat haze: the lower part of the page shimmers while the fire burns
    this.distort(2800, this.pageTargets(), (X, Y, t) => { const low = Math.max(0, (Y / H - 0.35) / 0.65); return [Math.sin(Y * 0.09 - t * 40) * 0.6 * low, Math.sin(X * 0.05 + t * 30) * 0.4 * low]; }, t => 7 * env(t));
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
  // acid: a splash lands and eats into the page — it spreads unevenly with tendrils, splatter drops start their own little holes,
  // drips run down from it, the burning edge glows and fizzes, and the page underneath is gone (black)
  acid(box) {
    const W = innerWidth, H = innerHeight, R = (a, b) => this.rnd(a, b), nz = this.noise();
    const k = Math.max(1.5, Math.sqrt(W * H / 260000)), cw = Math.ceil(W / k), ch = Math.ceil(H / k), S = Math.min(cw, ch);
    const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; box.appendChild(cv); const g = cv.getContext("2d");
    const cx = cw * R(0.38, 0.62), cy = ch * R(0.32, 0.48), Rm = S * R(0.3, 0.37);
    const drops = Array.from({ length: Math.floor(R(4, 8)) }, () => { const a = R(0, 6.28), d = Rm * R(0.85, 1.6); return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.8, r: Rm * R(0.07, 0.18), at: R(0.1, 0.4) }; });
    const drips = Array.from({ length: Math.floor(R(3, 6)) }, () => { const x0 = cx + R(-0.65, 0.65) * Rm, y0 = cy + Rm * R(0.35, 0.6); return { x0, y0, y1: Math.min(ch - 4, y0 + S * R(0.25, 0.65)), w: S * R(0.012, 0.026), at: R(0.3, 0.5), ph: R(0, 6.28) }; });
    // when each point gets eaten (0 = at once … ≥1.1 = never)
    const A = new Float32Array(cw * ch);
    for (let y = 0, i = 0; y < ch; y++) for (let x = 0; x < cw; x++, i++) {
      const u = x / S, v = y / S, slow = nz(u * 2.6, v * 2.6, 4), edge = nz(u * 16 + 9, v * 16 + 3, 2);
      const wx = x + (nz(u * 1.8 + 5, v * 1.8, 3) - 0.5) * S * 0.4, wy = y + (nz(u * 1.8, v * 1.8 + 7, 3) - 0.5) * S * 0.4;
      let dx = wx - cx, dy = wy - cy; if (dy > 0) dy *= 0.78;   // runs a bit further downwards
      let a = Math.hypot(dx, dy) / Rm * (0.62 + 0.75 * slow) + (edge - 0.5) * 0.14;
      for (const d of drops) { const q = Math.hypot(wx - d.x, wy - d.y) / d.r; if (q < 6) a = Math.min(a, d.at + q * 0.55 * (0.7 + 0.6 * slow) + (edge - 0.5) * 0.1); }
      for (const d of drips) { if (y < d.y0 || y > d.y1 + d.w * 2) continue;
        const f = Math.min(1, (y - d.y0) / (d.y1 - d.y0)), xc = d.x0 + Math.sin(y * 0.035 + d.ph) * d.w * 1.4 + (nz(d.ph, y / S * 6, 2) - 0.5) * d.w * 2.5, ww = d.w * (1 - 0.45 * f) * (0.75 + 0.5 * edge);
        const bead = Math.hypot(x - xc, (y - d.y1) * 0.8) < d.w * 1.5;
        if (Math.abs(x - xc) < ww || bead) a = Math.min(a, d.at + (Math.min(y, d.y1) - d.y0) / (S * 0.75) + (edge - 0.5) * 0.06); }
      A[i] = a;
    }
    const img = g.createImageData(cw, ch), px = new Uint32Array(img.data.buffer), rgba = (r, gg, b, al) => ((al << 24) | (b << 16) | (gg << 8) | r) >>> 0;
    const bubbles = [], smoke = [];
    this.animate(box, 3300, (t, dt) => {
      const p = 1.08 * (1 - Math.pow(1 - Math.min(1, t / 0.78), 2.3));   // how far the acid has eaten
      for (let i = 0; i < A.length; i++) { const e = p - A[i];
        if (e > 0.07) px[i] = e < 0.12 ? rgba(12, 18, 2, 255) : rgba(4, 5, 2, 255);   // hole
        else if (e > 0) { const f = e / 0.07; px[i] = rgba(Math.round(200 - 150 * f), Math.round(255 - 170 * f), Math.round(60 - 55 * f), 255); }   // burning edge: bright lime → scorched olive
        else if (e > -0.035) px[i] = rgba(150, 195, 30, Math.round(110 * (1 + e / 0.035)));   // wet stain ahead of the edge
        else px[i] = 0; }
      g.putImageData(img, 0, 0);
      // fizz: bubbles pop up along the burning edge, a little smoke drifts off
      if (t < 0.85) for (let n = 0; n < 160 && bubbles.length < 140; n++) { const i = Math.floor(Math.random() * A.length); if (Math.abs(A[i] - p) < 0.02) { bubbles.push({ x: i % cw, y: Math.floor(i / cw), r: R(0.6, 2.2) * (2.2 / k) * 1.4, life: R(0.25, 0.6), age: 0 }); if (Math.random() < 0.08) smoke.push({ x: i % cw, y: Math.floor(i / cw), life: R(0.8, 1.4), age: 0, dx: R(-6, 6) }); } }
      for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; b.age += dt; if (b.age > b.life) { bubbles.splice(i, 1); continue; } const f = b.age / b.life;
        g.beginPath(); g.arc(b.x, b.y - f * 2, b.r * (0.5 + f), 0, 6.283); g.fillStyle = `rgba(215,255,110,${(1 - f) * 0.9})`; g.fill(); }
      for (let i = smoke.length - 1; i >= 0; i--) { const m = smoke[i]; m.age += dt; if (m.age > m.life) { smoke.splice(i, 1); continue; } const f = m.age / m.life;
        g.beginPath(); g.arc(m.x + m.dx * f, m.y - f * 40 / k * 2, (3 + f * 10) / k * 2, 0, 6.283); g.fillStyle = `rgba(190,215,150,${Math.sin(Math.PI * f) * 0.22})`; g.fill(); }
    });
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
    const W = innerWidth, H = innerHeight, maxR = Math.hypot(W, H) / 2 + 80, band = 38;
    this.distort(ms, [document.documentElement], (X, Y, t) => {
      const rr = (1 - Math.pow(1 - t, 1.6)) * maxR, dx = X - W / 2, dy = Y - H / 2, d = Math.hypot(dx, dy) || 1, u = (d - rr) / band;
      const p = Math.abs(u) > 3 ? 0 : -u * Math.exp(-u * u) * 2.33; return [p * dx / d, p * dy / d];
    }, t => 20 * Math.min(1, t * 8) * (1 - t), t => { if (band0) band0.style.setProperty("--r", ((1 - Math.pow(1 - t, 1.6)) * maxR).toFixed(0) + "px"); });
  },
  // the page behind the dice (not the dice overlay): top bar + the page content, but not fixed bars inside it
  pageTargets() { const m = document.getElementById("main"); return [document.getElementById("topbar"), ...(m ? [...m.children] : [])].filter(e => e && getComputedStyle(e).position !== "fixed"); },
  /* bend elements with an SVG displacement map drawn every frame.
     field(X, Y, t) → [dx, dy] in −1…1 (screen px in, 0…1 time) · scale(t) → max shift in px */
  distort(ms, targets, field, scale, onFrame) {
    const W = innerWidth, H = innerHeight, cw = 120, ch = Math.round(cw * H / W), k = W / cw, root = document.documentElement;
    let host = document.getElementById("fxdisthost");
    if (!host) { document.body.insertAdjacentHTML("beforeend", `<svg id="fxdisthost" width="0" height="0" style="position:absolute;width:0;height:0" aria-hidden="true"></svg>`); host = document.getElementById("fxdisthost"); }
    const tag = "fxd" + Math.floor(Math.random() * 1e6);
    const fl = targets.map((el, n) => { const r = el === root ? { left: -scrollX, top: -scrollY } : el.getBoundingClientRect();
      host.insertAdjacentHTML("beforeend", `<filter id="${tag}${n}" filterUnits="userSpaceOnUse" x="-100" y="-100" width="99999" height="99999" color-interpolation-filters="sRGB"><feImage x="${-r.left}" y="${-r.top}" width="${W}" height="${H}" preserveAspectRatio="none" result="m"/><feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G" scale="0"/></filter>`);
      const f = host.lastElementChild, old = el.style.filter; el.style.filter = `url(#${tag}${n})`; return { el, f, old, img: f.firstElementChild, map: f.lastElementChild }; });
    const bg0 = root.style.backgroundColor; root.style.backgroundColor = getComputedStyle(document.body).backgroundColor;
    const cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; const g = cv.getContext("2d"), id = g.createImageData(cw, ch), px = id.data, t0 = performance.now();
    let over = false; const done = () => { if (over) return; over = true; fl.forEach(x => { x.el.style.filter = x.old; x.f.remove(); }); root.style.backgroundColor = bg0; };
    const frame = now => { if (over) return;
      const t = Math.min(1, (now - t0) / ms);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const [a, b] = field((x + 0.5) * k, (y + 0.5) * k, t), o = (y * cw + x) * 4;
        px[o] = 128 + 127 * Math.max(-1, Math.min(1, a)); px[o + 1] = 128 + 127 * Math.max(-1, Math.min(1, b)); px[o + 2] = 128; px[o + 3] = 255; }
      g.putImageData(id, 0, 0); const url = cv.toDataURL(), sc = scale(t).toFixed(1);
      fl.forEach(x => { x.img.setAttribute("href", url); x.map.setAttribute("scale", sc); }); if (onFrame) onFrame(t);
      if (t < 1) requestAnimationFrame(frame); else done(); };
    requestAnimationFrame(frame); setTimeout(done, ms + 500);
  },
  // psychic: the page behind the dice melts — wobbling, dripping columns — then snaps back
  psychic(box) {
    box.innerHTML = `<div class="pedge"></div>`;
    const W = innerWidth, H = innerHeight, ph = Math.random() * 6;
    this.distort(2800, this.pageTargets(), (X, Y, t) => {
      const x = X / W, y = Y / H, drip = (0.55 + 0.45 * Math.sin(x * 19 + ph) * Math.sin(x * 7.3 + ph * 2)) * (0.25 + 0.75 * y);
      return [0.45 * Math.sin(y * 18 + t * 14 + x * 4), -drip];
    }, t => 80 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 1.3));
  },
  // weapon types (slashing, piercing, bludgeoning) have no effect on purpose
};
