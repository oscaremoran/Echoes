'use strict';
// ── Opening cutscene (new game only): your pod skims the desert at dusk; a speeder far off fires a big purple orb;
// the pod is hit and goes down beyond the dunes; fade to the crash site. Drawn in screen space on the game canvas.
// F, Space or a click skips it.
const Intro = {
  on: false, t: 0, parts: [], fired: {}, DUR: 8.4, HIT: 4.4, FIRE: 3.2, DOWN: 6.3,
  start() { this.on = true; this.t = 0; this.parts = []; this.fired = {}; Input.clear(); },
  end() { this.on = false; this.parts = []; Input.clear(); G.fadeIn = 1; },
  once(k, t, fn) { if (!this.fired[k] && this.t >= t) { this.fired[k] = true; fn(); } },

  // where things are at time t (screen fractions → pixels)
  podAt(t, W, H) {
    if (t < this.HIT) return { x: lerp(-.12, .62, t / this.HIT) * W, y: H * .36 + Math.sin(t * 3) * 5, rot: Math.sin(t * 2) * .04 };
    const u = t - this.HIT; // hit: it keeps its speed for a moment, then drops, spinning
    return { x: (.62 + u * .09) * W, y: H * .36 + u * u * H * .085, rot: .25 + u * 1.6 };
  },
  // a dune band's surface at screen x: the same curve band() draws
  duneY(x, t, base, amp, speed, seed) { const X = x + t * speed; return base - (Math.sin(X * .006 + seed) * .5 + .5) * amp - vnoise(X * .01, seed) * amp * .6; },
  speederAt(t, W, H) { const x = W * (.86 - t * .01), hz = this.horizon(H); return { x, y: this.duneY(x, t, hz + H * .07, H * .05, 90, 11) - 7 }; },
  horizon(H) { return H * .62; },

  update(rdt) {
    const W = G.cw, H = G.ch; this.t += rdt;
    if (this.t > .5 && (Input.take('interact') || Input.take('dodge') || Input.take('light'))) return this.end();
    const P = this.podAt(this.t, W, H), S = this.speederAt(this.t, W, H);
    this.once('charge', this.FIRE - .6, () => Sfx.play('chargeup'));
    this.once('fire', this.FIRE, () => Sfx.play('bigshot'));
    this.once('hit', this.HIT, () => { Sfx.play('discharge'); Sfx.play('break'); for (let i = 0; i < 60; i++) this.spark(P.x, P.y, i % 3 ? '#c86bff' : '#fff1d0', rand(80, 520)); });
    this.once('down', this.DOWN, () => { Sfx.play('slam'); for (let i = 0; i < 40; i++) this.spark(P.x, this.horizon(H) + 6, i % 2 ? '#ffb347' : '#8a6a50', rand(40, 260), -1); });
    // thruster sparks before the hit, smoke and purple sparks after it
    if (this.t < this.HIT && Math.random() < .7) this.parts.push({ x: P.x - 40, y: P.y + rand(-3, 3), vx: -rand(120, 220), vy: rand(-10, 10), life: .35, max: .35, col: '#7ff7e4', s: rand(2, 4) });
    if (this.t > this.HIT && this.t < this.DOWN) for (let k = 0; k < 2; k++) this.parts.push({ x: P.x + rand(-8, 8), y: P.y + rand(-8, 8), vx: -rand(30, 90), vy: -rand(10, 40), life: 1.6, max: 1.6, col: Math.random() < .1 ? 'rgba(200,107,255,.7)' : 'rgba(60,50,52,.7)', s: rand(6, 14), smoke: true });
    if (this.t > this.FIRE - .6 && this.t < this.FIRE && Math.random() < .8) { const a = rand(0, TAU); this.parts.push({ x: S.x - 30 + Math.cos(a) * 26, y: S.y - 24 + Math.sin(a) * 26, vx: -Math.cos(a) * 60, vy: -Math.sin(a) * 60, life: .4, max: .4, col: '#d9a0ff', s: 2 }); }
    if (this.t > this.DOWN && this.t < this.DOWN + 1.6 && Math.random() < .6) this.parts.push({ x: P.x + rand(-30, 30), y: this.horizon(H) + rand(-4, 6), vx: rand(-20, 20), vy: -rand(20, 60), life: 2, max: 2, col: 'rgba(120,96,80,.5)', s: rand(10, 22), smoke: true });
    for (const q of this.parts) { q.x += q.vx * rdt; q.y += q.vy * rdt; if (q.g) q.vy += 400 * rdt; if (q.smoke) { q.s += rdt * 10; } q.life -= rdt; }
    this.parts = this.parts.filter(q => q.life > 0);
    if (this.t >= this.DUR) this.end();
  },
  spark(x, y, col, sp, up = 0) { const a = up ? rand(-Math.PI * .9, -Math.PI * .1) : rand(0, TAU); this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(.4, 1), max: 1, col, s: rand(2, 4), g: true }); },
  orbAt(t, W, H) { // from the speeder's gun to where the pod will be at the hit, along a shallow arc
    const u = clamp((t - this.FIRE) / (this.HIT - this.FIRE), 0, 1), S = this.speederAt(this.FIRE, W, H), P = this.podAt(this.HIT, W, H);
    return { x: lerp(S.x - 30, P.x, u), y: lerp(S.y - 24, P.y, u) - Math.sin(u * Math.PI) * H * .12, r: lerp(5, 24, u * u), u };
  },

  draw(g) {
    const W = G.cw, H = G.ch, t = this.t, hz = this.horizon(H), shake = t > this.HIT && t < this.HIT + .5 ? (this.HIT + .5 - t) * 18 : t > this.DOWN && t < this.DOWN + .4 ? (this.DOWN + .4 - t) * 10 : 0;
    g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); g.save(); g.translate(rand(-1, 1) * shake, rand(-1, 1) * shake);
    // dusk sky
    const sky = g.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#2a1830'); sky.addColorStop(.55, '#7a3a3a'); sky.addColorStop(1, '#e08a4e');
    g.fillStyle = sky; g.fillRect(-20, -20, W + 40, hz + 20);
    const sun = g.createRadialGradient(W * .3, hz - 10, 4, W * .3, hz - 10, H * .35); sun.addColorStop(0, 'rgba(255,214,150,.9)'); sun.addColorStop(.2, 'rgba(255,170,100,.35)'); sun.addColorStop(1, 'rgba(255,140,80,0)');
    g.fillStyle = sun; g.fillRect(0, 0, W, hz);
    // far mesas, then dunes in three bands, each scrolling at its own pace
    const band = (base, amp, col, speed, seed, flat) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(-20, H + 20);
      for (let x = -20; x <= W + 20; x += 8) {
        const X = x + t * speed;
        const y = flat ? base - (Math.floor(vnoise(X * .004 + seed, seed) * 4) / 4) * amp : this.duneY(x, t, base, amp, speed, seed);
        g.lineTo(x, y);
      }
      g.lineTo(W + 20, H + 20); g.fill();
    };
    band(hz, H * .09, '#5a2e34', 8, 3, true);
    band(hz + H * .02, H * .035, '#9a5a3e', 30, 7);
    band(hz + H * .07, H * .05, '#c8814c', 90, 11);
    // the speeder on the near dune, Vance at the gun, charging it
    const S = this.speederAt(t, W, H); g.save(); g.translate(S.x, S.y); g.scale(1.7, 1.7); g.translate(-S.x, -S.y);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(S.x, S.y + 6, 22, 4, 0, 0, TAU); g.fill();
    g.fillStyle = '#2a2024'; g.beginPath(); g.moveTo(S.x - 24, S.y); g.lineTo(S.x + 18, S.y - 3); g.lineTo(S.x + 24, S.y + 3); g.lineTo(S.x - 20, S.y + 4); g.fill();
    g.fillStyle = '#3b2d30'; g.fillRect(S.x - 6, S.y - 9, 10, 7); g.fillStyle = '#ffb26b'; g.fillRect(S.x - 3, S.y - 8, 4, 3); // Vance
    g.strokeStyle = '#2a2024'; g.lineWidth = 3; g.beginPath(); g.moveTo(S.x - 4, S.y - 4); g.lineTo(S.x - 18, S.y - 14); g.stroke();
    g.fillStyle = Math.sin(t * 10) > 0 ? '#ffe2a8' : '#c88a50'; g.fillRect(S.x - 26, S.y, 3, 2);
    g.restore();
    if (t > this.FIRE - .6 && t < this.FIRE + .1) { const k = clamp((t - this.FIRE + .6) / .6, 0, 1); this.glow(g, S.x - 30, S.y - 24, 6 + 16 * k, '200,107,255', .5 + .5 * k); }
    band(hz + H * .2, H * .06, '#dba065', 220, 17);
    // smoke behind, then the pod, then sparks and the orb
    for (const q of this.parts) if (q.smoke) { g.globalAlpha = clamp(q.life / q.max, 0, 1) * .8; g.fillStyle = q.col; g.beginPath(); g.arc(q.x, q.y, q.s, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    const P = this.podAt(t, W, H);
    if (t < this.DOWN) this.drawPod(g, P.x, P.y, P.rot, t > this.HIT);
    for (const q of this.parts) if (!q.smoke) { g.globalAlpha = clamp(q.life / q.max, 0, 1); g.fillStyle = q.col; g.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s); }
    g.globalAlpha = 1;
    if (t >= this.FIRE && t < this.HIT) {
      const O = this.orbAt(t, W, H);
      for (let k = 1; k <= 6; k++) { const B = this.orbAt(t - k * .04, W, H); g.globalAlpha = .12 * (7 - k) / 6; g.fillStyle = '#c86bff'; g.beginPath(); g.arc(B.x, B.y, B.r * .9, 0, TAU); g.fill(); }
      g.globalAlpha = 1; this.glow(g, O.x, O.y, O.r * 3, '200,107,255', .8);
      g.fillStyle = '#b452ff'; g.beginPath(); g.arc(O.x, O.y, O.r, 0, TAU); g.fill(); g.fillStyle = '#f2dcff'; g.beginPath(); g.arc(O.x - O.r * .25, O.y - O.r * .25, O.r * .45, 0, TAU); g.fill();
    }
    if (t >= this.HIT && t < this.HIT + .7) { const u = (t - this.HIT) / .7, Ph = this.podAt(this.HIT, W, H); g.strokeStyle = `rgba(210,140,255,${1 - u})`; g.lineWidth = 6 * (1 - u) + 1; g.beginPath(); g.arc(Ph.x, Ph.y, 20 + u * 160, 0, TAU); g.stroke(); }
    if (t >= this.DOWN && t < this.DOWN + .6) { const u = (t - this.DOWN) / .6; this.glow(g, P.x, hz + 4, 40 + u * 120, '255,170,80', 1 - u); }
    g.restore();
    // white flash on the hit, letterbox, fades, skip hint
    g.setTransform(G.dpr, 0, 0, G.dpr, 0, 0);
    if (t >= this.HIT && t < this.HIT + .35) { g.fillStyle = `rgba(255,240,255,${.7 * (1 - (t - this.HIT) / .35)})`; g.fillRect(0, 0, W, H); }
    const bar = H * .1; g.fillStyle = '#000'; g.fillRect(0, 0, W, bar); g.fillRect(0, H - bar, W, bar);
    const fade = Math.max(clamp(1 - t / 1, 0, 1), clamp((t - (this.DUR - 1.4)) / 1.2, 0, 1));
    if (fade > 0) { g.fillStyle = `rgba(0,0,0,${fade})`; g.fillRect(0, 0, W, H); }
    g.font = '500 13px "Chakra Petch",sans-serif'; g.textAlign = 'right'; g.fillStyle = 'rgba(239,230,214,.45)'; g.fillText('F or Space to skip', W - 24, H - bar / 2 + 4);
  },
  glow(g, x, y, r, col, a) { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); },
  drawPod(g, x, y, rot, hurt) { // side view: white hull, teal canopy, thruster
    g.save(); g.translate(x, y); g.rotate(rot);
    if (!hurt) { const fl = 14 + Math.random() * 8; const gr = g.createLinearGradient(-30, 0, -30 - fl, 0); gr.addColorStop(0, 'rgba(127,247,228,.95)'); gr.addColorStop(1, 'rgba(127,247,228,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(-28, -5); g.lineTo(-30 - fl, 0); g.lineTo(-28, 5); g.fill(); }
    g.fillStyle = '#d9d2c4'; g.beginPath(); g.roundRect(-30, -11, 60, 22, 11); g.fill();
    g.fillStyle = '#8a8478'; g.fillRect(-30, 2, 60, 4);
    g.fillStyle = hurt ? '#1d4a44' : '#21a594'; g.beginPath(); g.roundRect(6, -8, 18, 9, 4); g.fill();
    g.fillStyle = '#8a8478'; g.beginPath(); g.moveTo(-14, 6); g.lineTo(-24, 16); g.lineTo(-6, 8); g.fill(); // fin
    if (hurt) { g.fillStyle = '#2a1d22'; g.beginPath(); g.moveTo(-6, -11); g.lineTo(4, -2); g.lineTo(-2, 5); g.lineTo(-12, -4); g.fill(); g.fillStyle = 'rgba(200,107,255,.8)'; g.beginPath(); g.arc(-4, -3, 3, 0, TAU); g.fill(); }
    g.restore();
  }
};
