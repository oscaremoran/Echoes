'use strict';
// ── Shared helpers, input, audio ─────────────────────────────────────────────
const TILE = 32, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const turnTo = (a, b, step) => a + clamp(angDiff(a, b), -step, step);
const rand = (a, b) => a + Math.random() * (b - a);
const now = () => performance.now() / 1000;
const rgb = (r, g, b) => `rgb(${r | 0},${g | 0},${b | 0})`;
function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function mulberry(s) { return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, s = t => t * t * (3 - 2 * t);
  const u = s(xf), v = s(yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}

const G = {}; // global game state (filled in game.js)

// ── Input: held actions plus a short press buffer so inputs during commitment aren't lost
const Input = {
  down: {}, buf: {}, mouse: { x: 0, y: 0, last: -99 },
  KEY: {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    Space: 'space', KeyE: 'fire', KeyF: 'interact', KeyX: 'swap', Tab: 'lock', KeyM: 'map', Escape: 'pause'
  },
  // One key, two actions: a quick tap does the first, holding past the threshold does the second.
  // Space: moving, it dodges at once; standing still, a tap dodges (a backstep) and holding uses an injector.
  COMBO: { space: ['dodge', 'heal', .2] },
  moving() { return !!(this.down.up || this.down.down || this.down.left || this.down.right); },
  held: {},
  press(a) { if (!this.down[a]) this.buf[a] = now(); this.down[a] = true; },
  init(cv) {
    addEventListener('keydown', e => {
      const a = this.KEY[e.code]; if (!a) return;
      if (a === 'pause') { e.preventDefault(); if (!e.repeat) G.onPauseKey && G.onPauseKey(); return; }
      if (a === 'map') { if (!e.repeat) G.onMapKey && G.onMapKey(); return; }
      if (G.uiOpen) return; // menus keep Tab, Space and the arrow keys for buttons and sliders
      e.preventDefault();
      if (a === 'space' && this.moving()) { if (!e.repeat) this.press('dodge'); return; } // a dodge never waits
      if (this.COMBO[a]) { if (!e.repeat && !this.held[a]) this.held[a] = { t: now(), fired: false }; return; }
      if (!e.repeat) this.press(a); else this.down[a] = true;
    });
    addEventListener('keyup', e => {
      const a = this.KEY[e.code]; if (!a) return;
      this.down[a] = false; if (a === 'space') this.down.dodge = false;
      const h = this.held[a];
      if (h) { if (!h.fired) this.buf[this.COMBO[a][0]] = now(); delete this.held[a]; }
    });
    cv.addEventListener('mousedown', e => {
      const a = e.button === 0 ? 'light' : e.button === 1 ? 'lock' : null;
      this.mouse.x = e.offsetX; this.mouse.y = e.offsetY; this.mouse.last = now();
      if (a && !G.uiOpen) { e.preventDefault(); this.press(a); }
    });
    addEventListener('mouseup', e => { const a = e.button === 0 ? 'light' : null; if (a) this.down[a] = false; });
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('mousemove', e => { this.mouse.x = e.offsetX; this.mouse.y = e.offsetY; this.mouse.last = now(); });
    addEventListener('blur', () => { this.down = {}; this.held = {}; });
  },
  tick() {
    for (const k in this.held) {
      const h = this.held[k], [tap, hold, th] = this.COMBO[k];
      if (h.fired) continue;
      if (k === 'space' && this.moving()) { h.fired = true; this.buf[tap] = now(); continue; } // started moving mid-hold: it's a dodge after all
      if (now() - h.t < th) continue;
      h.fired = true;
      this.buf[hold] = now();
    }
  },
  take(a, win = .28) { const t = this.buf[a]; if (t !== undefined && now() - t <= win) { delete this.buf[a]; return true; } return false; },
  peek(a, win = .28) { const t = this.buf[a]; return t !== undefined && now() - t <= win; },
  clear() { this.buf = {}; this.down = {}; this.held = {}; }
};

// ── Tiny synthesized sound effects (WebAudio, started on first click)
const Sfx = {
  ctx: null, out: null,
  init() {
    if (this.ctx) return;
    try { const C = window.AudioContext || window.webkitAudioContext; this.ctx = new C(); this.out = this.ctx.createGain(); this.out.gain.value = .45 * this.level(); this.out.connect(this.ctx.destination); } catch (e) { this.ctx = null; }
  },
  // effects follow the one volume slider (saved with the music's): 0.6, the default, is full effects volume
  level() { let v = .6; try { const s = parseFloat(localStorage.getItem('echoes-music-vol')); if (!isNaN(s)) v = s; } catch (e) { } return Math.min(1.5, v / .6); },
  setVolume(v) { if (this.out) this.out.gain.setTargetAtTime(.45 * Math.min(1.5, v / .6), this.ctx.currentTime, .05); },
  tone(f, d, type = 'square', v = .1, f2 = 0, delay = 0) {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + d + .02);
  },
  noise(d, v = .15, freq = 1200, q = 1) {
    const c = this.ctx; if (!c) return;
    const n = Math.max(1, Math.floor(c.sampleRate * d)), b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = v;
    s.connect(f); f.connect(g); g.connect(this.out); s.start();
  },
  play(n) {
    if (!this.ctx) return;
    switch (n) {
      case 'swing': this.noise(.12, .12, 2600, .8); break;
      case 'heavy': this.noise(.24, .2, 900, .7); break;
      case 'hit': this.noise(.08, .3, 1800, 1.5); this.tone(180, .08, 'square', .05, 90); break;
      case 'armor': this.tone(950, .12, 'triangle', .08, 700); this.noise(.05, .15, 4000, 2); break;
      case 'core': this.tone(1200, .18, 'sine', .1, 600); this.noise(.08, .25, 2200, 1); break;
      case 'hurt': this.tone(220, .2, 'sawtooth', .1, 80); break;
      case 'whiff': this.noise(.08, .08, 3200, 2); break;
      case 'dodge': this.noise(.18, .1, 700, .6); break;
      case 'perfect': this.tone(600, .35, 'sine', .1, 1300); break;
      case 'shot': this.tone(900, .09, 'square', .05, 300); this.noise(.05, .1, 3000, 1); break;
      case 'break': this.tone(120, .5, 'sawtooth', .12, 40); this.noise(.4, .25, 500, .6); break;
      case 'heal': this.tone(500, .5, 'sine', .07, 900); break;
      case 'pickup': this.tone(700, .1, 'triangle', .08); this.tone(1050, .15, 'triangle', .08, 0, .08); break;
      case 'station': this.tone(330, .9, 'sine', .08, 660); this.tone(495, 1, 'sine', .05, 990, .1); break;
      case 'slam': this.tone(70, .5, 'sawtooth', .16, 35); this.noise(.5, .3, 300, .5); break;
      case 'tele': this.tone(820, .1, 'square', .03); break;
      case 'telered': this.tone(300, .2, 'sawtooth', .05, 520); break;
      case 'eswing': this.noise(.1, .08, 1600, .9); break;
      case 'spit': this.noise(.12, .1, 600, 3); break;
      case 'death': this.tone(200, 1.2, 'sine', .12, 50); break;
      case 'kill': this.noise(.3, .16, 700, .8); break;
      case 'empty': this.tone(200, .05, 'square', .04); break;
      case 'finisher': this.tone(90, .4, 'sawtooth', .14, 40); this.noise(.3, .3, 1400, .7); break;
      case 'ability': this.tone(400, .3, 'triangle', .09, 1200); break;
      case 'charge': this.tone(60, .7, 'sawtooth', .12, 120); break;
      case 'discharge': this.tone(1600, .6, 'sawtooth', .07, 200); this.noise(.5, .25, 1800, .5); break;
      case 'chargeup': this.tone(500, .12, 'triangle', .06, 1400); break;
      case 'bigshot': this.tone(1400, .25, 'sawtooth', .08, 160); this.noise(.18, .22, 2400, .8); break;
      case 'radio': this.noise(.16, .07, 2600, 2.5); this.tone(1800, .05, 'square', .02, 0, .12); break;
      case 'roar': this.tone(55, 1.4, 'sawtooth', .16, 90); this.noise(1.2, .2, 400, .4); break;
    }
  }
};
