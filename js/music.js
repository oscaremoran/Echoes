'use strict';
// ── Procedural score with a groove. Every area has a tempo, a four-chord progression, an arpeggio,
// a syncopated bass line and hats over a soft pad. Combat brings in kick and snare; the boss gets everything.
const Music = {
  ctx: null, out: null, bus: null, layer: null, mood: null, vol: .6, timer: 0, combatUntil: 0,
  MOODS: {
    //            key (midi)  bpm   chords as semitone offsets from the key (one per bar)
    frontier: { root: 50, bpm: 112, prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], wave: 'triangle', cut: 1500, swing: .08 },
    outpost: { root: 43, bpm: 118, prog: [[0, 4, 7], [5, 9, 12], [9, 12, 16], [7, 11, 14]], wave: 'square', cut: 1700, swing: 0, bell: true },
    quarry: { root: 40, bpm: 104, prog: [[0, 3, 7], [5, 9, 12], [10, 14, 17], [3, 7, 10]], wave: 'triangle', cut: 1200, swing: .1 },
    dark: { root: 45, bpm: 96, prog: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], wave: 'sine', cut: 900, swing: .06, drip: true },
    boss: { root: 48, bpm: 140, prog: [[0, 3, 7], [1, 5, 8], [0, 3, 7], [8, 12, 15]], wave: 'sawtooth', cut: 1400, swing: 0, boss: true },
    verdant: { root: 52, bpm: 116, prog: [[0, 4, 7], [2, 6, 9], [7, 11, 14], [4, 7, 11]], wave: 'triangle', cut: 1800, swing: .1, bell: true },
    canopy: { root: 47, bpm: 100, prog: [[0, 4, 7], [2, 6, 9], [9, 12, 16], [7, 11, 14]], wave: 'sine', cut: 1100, swing: .08, drip: true },
    gardener1: { root: 51, bpm: 120, prog: [[0, 3, 7], [5, 8, 12], [3, 7, 10], [7, 10, 14]], wave: 'triangle', cut: 1700, swing: 0, boss: true, bell: true },
    gardener2: { root: 51, bpm: 132, prog: [[0, 3, 7], [5, 8, 12], [8, 12, 15], [7, 10, 14]], wave: 'square', cut: 1800, swing: 0, boss: true, bell: true },
    gardener3: { root: 53, bpm: 144, prog: [[0, 3, 7], [1, 5, 8], [5, 8, 12], [7, 10, 14]], wave: 'sawtooth', cut: 1900, swing: 0, boss: true, bell: true },
    calm: { root: 55, bpm: 108, prog: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], wave: 'triangle', cut: 1600, swing: .08 }
  },
  ARP: [0, 1, 2, 1, 0, 2, 1, 2],
  hz: m => 440 * Math.pow(2, (m - 69) / 12),

  start() {
    if (this.ctx || !Sfx.ctx) return;
    const c = this.ctx = Sfx.ctx;
    try { const v = parseFloat(localStorage.getItem('echoes-music-vol')); if (!isNaN(v)) this.vol = v; } catch (e) { }
    this.out = c.createGain(); this.out.gain.value = this.vol * .8; this.out.connect(c.destination);
    this.bus = c.createGain(); const d = c.createDelay(2), fb = c.createGain(), lp = c.createBiquadFilter();
    d.delayTime.value = .32; fb.gain.value = .3; lp.type = 'lowpass'; lp.frequency.value = 2400;
    this.bus.connect(d); d.connect(lp); lp.connect(fb); fb.connect(d); lp.connect(this.out);
    const n = c.sampleRate; this.noiseBuf = c.createBuffer(1, n, c.sampleRate); const ch = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
    this.timer = setInterval(() => this.tick(), 50);
  },
  // seconds until the next beat, if the music is playing at this tempo (the Gardener strikes on it)
  beatIn(bpm) {
    const L = this.layer; if (!this.ctx || !L || L.M.bpm !== bpm) return null;
    const b = 60 / bpm, ph = (this.ctx.currentTime - L.t0) / b; return (Math.ceil(ph + 1e-6) - ph) * b;
  },
  setVolume(v) { this.vol = v; Sfx.setVolume(v); try { localStorage.setItem('echoes-music-vol', v); } catch (e) { } if (this.out) this.out.gain.setTargetAtTime(v * .8, this.ctx.currentTime, .1); },

  set(mood) {
    if (!this.ctx || mood === this.mood) return;
    this.mood = mood; const c = this.ctx, t = c.currentTime, M = this.MOODS[mood];
    if (this.layer) { const old = this.layer; old.g.gain.cancelScheduledValues(t); old.g.gain.setTargetAtTime(0, t, .6); setTimeout(() => old.pads.forEach(o => { try { o.stop(); } catch (e) { } }), 4000); }
    const g = c.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, t, .8); g.connect(this.out);
    const mk = v => { const x = c.createGain(); x.gain.value = v; x.connect(g); return x; };
    const L = { g, M, arp: mk(1), bass: mk(1), hat: mk(1), drums: mk(M.boss ? 1 : 0), padG: mk(1), pads: [], duck: 1 };
    L.arp.connect(this.bus);
    // soft pad holding the current chord
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = M.cut * .6; f.connect(L.padG);
    const pg = c.createGain(); pg.gain.value = .012; pg.connect(f);
    for (let i = 0; i < 3; i++) for (const det of [-8, 8]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = det; o.frequency.value = this.hz(M.root + M.prog[0][i]); o.connect(pg); o.start(); L.pads.push(o); }
    this.layer = L; this.step = 0; this.next = t + .15; L.t0 = this.next;
  },

  voice(dest, m, t, dur, type, v, cut) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = this.hz(m);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    if (cut) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(Math.max(80, cut * .15), t + dur); o.connect(f); f.connect(g); } else o.connect(g);
    g.connect(dest); o.start(t); o.stop(t + dur + .02);
  },
  noise(dest, t, dur, v, type, freq) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noiseBuf; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random() * .5); s.stop(t + dur + .02);
  },
  kick(dest, t, v) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .14); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + .22); o.connect(g); g.connect(dest); o.start(t); o.stop(t + .25); },

  tick() {
    const L = this.layer; if (!L) return;
    const c = this.ctx, M = L.M, sixteenth = 60 / M.bpm / 4, ahead = c.currentTime + .25;
    // a background tab throttles this timer: skip the missed notes instead of playing them all at once
    if (this.next < c.currentTime) this.next = c.currentTime + .05;
    while (this.next < ahead) {
      const i = this.step % 16, bar = Math.floor(this.step / 16), chord = M.prog[bar % M.prog.length];
      const t = this.next + (i % 2 ? M.swing * sixteenth : 0), R = M.root;
      if (i === 0) L.pads.forEach((o, k) => o.frequency.setTargetAtTime(this.hz(R + chord[Math.floor(k / 2)] - 12), t, .08));
      // arpeggio on eighths, an octave lift every other bar
      if (i % 2 === 0 && Math.random() < .9) {
        const n = R + 12 + chord[this.ARP[(i / 2 + bar) % 8]] + (bar % 2 ? 12 : 0);
        this.voice(L.arp, n, t, sixteenth * 3, M.wave, M.wave === 'square' || M.wave === 'sawtooth' ? .022 : .04, M.cut);
        if (M.bell && i % 8 === 0) this.voice(L.arp, n + 12, t, .9, 'sine', .025);
      }
      // bass: downbeat, syncopated push, and the fifth on beat three
      if (i === 0 || i === 10 || (i === 6 && Math.random() < .6) || (i === 14 && Math.random() < .5))
        this.voice(L.bass, R - 12 + chord[0], t, sixteenth * 2.2, 'sawtooth', .075, 700);
      if (i === 8) this.voice(L.bass, R - 12 + chord[2] - (chord[2] >= 12 ? 12 : 0), t, sixteenth * 2, 'sawtooth', .065, 700);
      // hats on the off-beats
      if (i % 4 === 2) this.noise(L.hat, t, .05, .035, 'highpass', 7000);
      else if (i % 2 === 1 && Math.random() < .35) this.noise(L.hat, t, .03, .015, 'highpass', 8000);
      // drums (combat / boss)
      if (i % 4 === 0) this.kick(L.drums, t, .3);
      if (i === 4 || i === 12) this.noise(L.drums, t, .16, .14, 'bandpass', 1800);
      if (M.boss && i === 14) this.kick(L.drums, t, .2);
      if (M.drip && i === 7 && Math.random() < .3) this.voice(L.arp, 88 + Math.floor(Math.random() * 7), t, .2, 'sine', .03);
      this.step++; this.next += sixteenth;
    }
  },
  // pick the mood from where the player is; bring in drums while fighting
  update(G) {
    if (!this.ctx) return;
    let mood = 'frontier';
    const r = G.region && G.region.name;
    if (G.bossActive) mood = G.boss && G.boss.type === 'gardener' ? 'gardener' + G.boss.phase : 'boss';
    else if (G.save && G.save.bossDead && (r === 'The Deep Bore' || r === 'Excavation Shaft')) mood = 'calm';
    else if (r === 'Relay Outpost Kestrel') mood = 'outpost';
    else if (r === 'The Canopy Floor' || r === 'The Glade') mood = 'canopy';
    else if (G.region && G.region.realm === 'The Verdant') mood = 'verdant';
    else if (r === 'Open-Cut Quarry') mood = 'quarry';
    else if (r === 'Collapsed Hollow' || r === 'Excavation Shaft' || r === 'The Deep Bore') mood = 'dark';
    this.set(mood);
    const L = this.layer; if (!L) return;
    const t = this.ctx.currentTime, p = G.player;
    if (p && G.enemies.some(e => !e.dead && !e.dormant && !e.d.boss && e.state !== 'idle' && e.state !== 'return' && dist(e, p) < 650)) this.combatUntil = t + 3;
    const drums = L.M.boss ? 1 : t < this.combatUntil ? .85 : 0;
    if (L.drumT !== drums) { L.drumT = drums; L.drums.gain.setTargetAtTime(drums, t, drums ? .15 : 1.2); }
    const duck = G.dying ? .25 : 1;
    if (L.duck !== duck) { L.duck = duck; L.g.gain.setTargetAtTime(duck, t, .5); }
  }
};
