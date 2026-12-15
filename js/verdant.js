'use strict';
// ── The Verdant: the Gardener (the region's boss) and Vance's part in it.
// Story text lives in data.js (VERDANT). State in G.save.q: split (Vance went his own way at the Gorge),
// rescued (he cut you out of the Matriarch's vines), gladeIntro, end2. What happens is shown, never narrated in brackets.
const GLADE = { x: 264, y: 75, r: 12 };

// ── The Gardener: a fast, light duelist. Its attacks land on the music's beat, and the tempo rises each phase.
// Every attack is decided when it's telegraphed (where it lands and when), then plays out exactly as shown.
class Gardener extends Enemy {
  constructor(x, y) {
    super('gardener', x, y);
    this.dormant = true; this.phase = 1; this.face = -Math.PI / 2; this.idle = 1; this.seq = null; this.clk = 0; this.orbit = 1;
  }
  bpm() { return [0, 120, 132, 144][this.phase]; }
  beat() { return 60 / this.bpm(); }
  toBeat() { // seconds until the next beat, from the music when it's playing at this tempo
    const m = Music.beatIn && Music.beatIn(this.bpm()); if (m != null) return m;
    const b = this.beat(); return b - (this.clk % b);
  }
  wake() { this.dormant = false; this.state = 'intro'; this.t = 0; Sfx.play('roar'); G.shake(8); }
  spd() { return this.d.speed * (1 + (this.phase - 1) * .12); }
  update(dt) {
    if (this.dead) { this.deadT += dt; if (this.deadT > 1.4 && !this.reported) { this.reported = true; G.onGardenerDead(); } return; }
    if (this.dormant) return;
    this.clk += dt;
    for (const k of ['flash', 'markT', 'showBar']) if (this[k] > 0) this[k] -= dt;
    this.stgT -= dt; if (this.stgT <= 0 && this.state !== 'broken') this.stg = Math.max(0, this.stg - this.d.poise * .15 * dt);
    this.t += dt; let tv = null;
    switch (this.state) {
      case 'intro': if (this.t >= 1.4) { this.state = 'chase'; this.t = 0; this.idle = .4; } break;
      case 'chase': tv = this.decide(dt); break;
      case 'attack': this.updSeq(dt); break;
      case 'crashed': if (this.t >= (this.openDur || 1.4)) { this.state = 'chase'; this.t = 0; this.idle = .3; } break;
      case 'stagger': if (this.t >= this.stagDur) { this.state = 'chase'; this.t = 0; this.idle = .3; } break;
      case 'broken': if (this.t >= 2.8) { this.state = 'chase'; this.t = 0; this.stg = 0; this.idle = .2; } break;
      case 'transition': if (this.t >= 1.8) { this.state = 'chase'; this.t = 0; this.idle = .5; } break;
    }
    if (tv) { const k = 1 - Math.exp(-8 * dt); this.vx = lerp(this.vx, tv.x, k); this.vy = lerp(this.vy, tv.y, k); }
    else if (this.state !== 'attack') { this.vx *= Math.exp(-8 * dt); this.vy *= Math.exp(-8 * dt); }
    World.move(this, this.vx * dt, this.vy * dt);
    this.anim += dt * (2 + Math.hypot(this.vx, this.vy) / 40);
  }
  // between attacks it circles you at a duelist's distance
  decide(dt) {
    const p = G.player, d = dist(this, p), a = angTo(this, p);
    this.face = turnTo(this.face, a, dt * this.d.turn);
    if (Math.random() < dt * .3) this.orbit *= -1;
    const want = 190, radial = clamp((d - want) / 120, -1, 1), side = a + this.orbit * Math.PI / 2; // circle at a duelist's distance, closing or opening the gap
    const vx = Math.cos(side) * (1 - Math.abs(radial)) + Math.cos(a) * radial, vy = Math.sin(side) * (1 - Math.abs(radial)) + Math.sin(a) * radial, n = Math.hypot(vx, vy) || 1;
    if ((this.idle -= dt) > 0 || p.state === 'dead') return { x: vx / n * this.spd() * .7, y: vy / n * this.spd() * .7 };
    // its repertoire grows each phase; it rarely repeats itself, and never three times running
    const opts = [['combo', 3], ['seeds', d > 140 ? 2.2 : 1], ['spin', d < 240 ? 2 : .4]];
    if (d > 150) opts.push(['dash', 1.8]);
    if (this.phase >= 2) opts.push(['petal', 1.6], ['blink', 2]);
    for (const o of opts) if (o[0] === this.last) o[1] *= this.last === this.last2 ? 0 : .25;
    let tot = 0; for (const o of opts) tot += o[1];
    let r = Math.random() * tot; for (const [k, w] of opts) { r -= w; if (r <= 0) { this.begin(k); return null; } }
    return null;
  }
  begin(kind) {
    const b = this.beat(), now = G.time; let first = now + this.toBeat(); if (first - now < .2) first += b;
    const items = []; this.last2 = this.last; this.last = kind;
    if (kind === 'combo') {
      const n = 2 + this.phase, late = [0, 0, .3, .4][this.phase]; let at = first + b;
      for (let i = 0; i < n; i++) { if (i > 0) at += Math.random() < late ? b * 1.5 : b; items.push({ kind: 'cut', at }); } // some strikes hold half a beat
      if (this.phase === 3 && Math.random() < .45) items.push({ kind: 'dash', at: at + b * 2 }); // phase 3: the dance ends in a dash-cut
      VStory.call('combo');
    } else if (kind === 'dash') { items.push({ kind: 'dash', at: first + b * 2 }); VStory.call('dash'); }
    else if (kind === 'petal') { items.push({ kind: 'petal', at: first + b * 2 }); this.gaps = G.makeGaps(3); VStory.call('petal'); }
    else if (kind === 'seeds') { // seeds thrown on the beat, each landing where you stood just before (phase 3: on the half-beat)
      const n = 2 + this.phase, step = this.phase === 3 ? b * .5 : b; for (let i = 0; i < n; i++) items.push({ kind: 'seed', at: first + b * 2 + i * step });
      VStory.call('seeds');
    } else if (kind === 'spin') { // a pirouette: a ring of blades around it. From phase 2 a second one follows, half a beat late
      items.push({ kind: 'spin', at: first + b * 2 }); if (this.phase >= 2) items.push({ kind: 'spin', at: first + b * 3.5 });
      VStory.call('spin');
    } else if (kind === 'blink') { // it vanishes and cuts from behind you; phase 3 follows up with another cut
      items.push({ kind: 'blink', at: first + b * 2 }); if (this.phase === 3) items.push({ kind: 'cut', at: first + b * 3 });
      VStory.call('blink');
    }
    let prev = now; for (const it of items) { it.from = prev; prev = it.at; }
    this.seq = { kind, items, i: 0 }; this.state = 'attack'; this.t = 0; this.atk = { id: kind };
    Sfx.play(kind === 'dash' ? 'telered' : 'tele');
  }
  cur() { return this.seq && this.seq.items[this.seq.i]; }
  // where the current item will land: its aim follows you until just before it lands, then holds
  lockT(it) { return it.kind === 'cut' ? .2 : it.kind === 'seed' ? .45 : .35; }
  updSeq(dt) {
    const it = this.cur(); if (!it) return this.endSeq();
    const now = G.time, tgt = G.player, locked = now >= it.at - this.lockT(it);
    this.vx *= .8; this.vy *= .8;
    if (it.kind === 'spin' && !locked && dist(this, tgt) > 70) { const a = angTo(this, tgt); this.vx = Math.cos(a) * this.spd() * .85; this.vy = Math.sin(a) * this.spd() * .85; } // it glides in, turning
    if (!locked || it.zx === undefined) {
      this.face = turnTo(this.face, angTo(this, tgt), dt * 12); it.zx = this.x; it.zy = this.y; it.face = this.face; it.L = this.reachLen(it, tgt);
      if (it.kind === 'seed') { it.zx = tgt.x; it.zy = tgt.y; } // lands where you are
      if (it.kind === 'blink') { // behind you, facing you (or beside you if a wall is in the way)
        const a = angTo(this, tgt); let bx = tgt.x + Math.cos(a) * 110, by = tgt.y + Math.sin(a) * 110;
        if (World.solidPx(bx, by)) { bx = tgt.x + Math.cos(a + Math.PI / 2) * 110; by = tgt.y + Math.sin(a + Math.PI / 2) * 110; }
        if (World.solidPx(bx, by)) { bx = this.x; by = this.y; }
        it.zx = bx; it.zy = by; it.face = Math.atan2(tgt.y - by, tgt.x - bx);
      }
    }
    if (now >= it.at && !it.done) { it.done = true; this.resolve(it); this.seq.i++; if (!this.cur()) this.endSeq(); }
  }
  reachLen(it, tgt) {
    if (it.kind === 'cut') return 150;
    if (it.kind === 'dash') { let L = 40; while (L < 560 && !World.solidPx(this.x + Math.cos(this.face) * (L + this.r), this.y + Math.sin(this.face) * (L + this.r))) L += 16; return L; }
    return 0;
  }
  zoneOf(it) { // the true hit area of a sequence item
    if (!it || it.zx === undefined) return null;
    if (it.kind === 'petal') return { kind: 'circle', cx: it.zx, cy: it.zy, R: 105 };
    if (it.kind === 'seed') return { kind: 'circle', cx: it.zx, cy: it.zy, R: 62 };
    if (it.kind === 'spin') return { kind: 'circle', cx: it.zx, cy: it.zy, R: 128 };
    if (it.kind === 'blink') return { kind: 'sector', cx: it.zx, cy: it.zy, face: it.face, R: 96 + this.r, h: .6, T: 0 };
    if (it.kind === 'cut') return { kind: 'sector', cx: it.zx, cy: it.zy, face: it.face, R: 100 + this.r, h: .42, T: it.L - 100 };
    return { kind: 'line', cx: it.zx, cy: it.zy, face: it.face, L: it.L, w: 34 };
  }
  inZone(z, o) {
    if (z.kind === 'circle') return Math.hypot(o.x - z.cx, o.y - z.cy) <= z.R + (o.r || 12) * .5;
    const fx = Math.cos(z.face), fy = Math.sin(z.face), dx = o.x - z.cx, dy = o.y - z.cy, along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
    if (z.kind === 'line') return along > -10 && along < z.L + 20 && side < z.w + (o.r || 12) * .5;
    // a sector stretched along its lunge: in the arc at either end, or in the band between
    const inArc = (cx, cy) => { const d = Math.hypot(o.x - cx, o.y - cy); return d <= z.R + (o.r || 12) * .5 && Math.abs(angDiff(z.face, Math.atan2(o.y - cy, o.x - cx))) <= z.h + .15; };
    return inArc(z.cx, z.cy) || inArc(z.cx + fx * z.T, z.cy + fy * z.T) || (along > 0 && along < z.T && side < Math.sin(z.h) * z.R);
  }
  resolve(it) {
    const z = this.zoneOf(it), p = G.player;
    this.zoneFlash = { z, until: G.time + .3 };
    if (it.kind === 'cut' || it.kind === 'dash') { // it moves through the strike: a lunge or a dash
      const L = it.kind === 'cut' ? Math.max(0, it.L - 100) : it.L, ex = it.zx + Math.cos(it.face) * L, ey = it.zy + Math.sin(it.face) * L;
      for (let k = 0; k < 6; k++) G.ghosts.push({ x: lerp(this.x, ex, k / 6), y: lerp(this.y, ey, k / 6), face: this.face, t: k * .02 });
      this.x = ex; this.y = ey; World.collide(this);
      Sfx.play(it.kind === 'cut' ? 'eswing' : 'charge');
    }
    if (it.kind === 'blink') { // gone, and behind you
      for (let k = 0; k < 6; k++) G.ghosts.push({ x: lerp(this.x, it.zx, k / 6), y: lerp(this.y, it.zy, k / 6), face: this.face, t: k * .02 });
      G.burst(this.x, this.y, 14, '#f2b8e0', 200, 3, .5); this.x = it.zx; this.y = it.zy; this.face = it.face; World.collide(this); Sfx.play('eswing');
    }
    if (it.kind === 'seed') { G.burst(it.zx, it.zy, 16, '#f2b8e0', 220, 3, .6); G.ring(it.zx, it.zy, 62, '#f2b8e0'); Sfx.play('hit'); G.shake(3); }
    if (it.kind === 'spin') { G.ring(it.zx, it.zy, 128, '#f2b8e0'); G.burst(it.zx, it.zy, 24, '#f2b8e0', 320, 3, .5); Sfx.play('eswing'); G.shake(5); }
    if (it.kind === 'petal') {
      G.ring(it.zx, it.zy, 105, '#f2b8e0'); G.burst(it.zx, it.zy, 30, '#f2b8e0', 300, 3, .8); Sfx.play('slam'); G.shake(8);
      G.waves.push({ x: it.zx, y: it.zy, r: 105, max: 460, speed: 300, thick: 18, dmg: 12, hit: false, col: '#f2b8e0', gaps: this.gaps });
    }
    const dmg = { cut: 13, dash: 20, petal: 20, seed: 12, spin: 16, blink: 15 }[it.kind];
    if (this.inZone(z, p)) G.hitPlayer(this, { dmg, red: true, kb: 280, owner: this });
    else if (this.nearZone(z, p)) G.nearMiss();
  }
  nearZone(z, p) { const big = Object.assign({}, z, z.kind === 'circle' ? { R: z.R + 60 } : z.kind === 'line' ? { w: z.w + 50 } : { R: z.R + 60, h: z.h + .4 }); return this.inZone(big, p); }
  endSeq() {
    const k = this.seq && this.seq.kind; this.seq = null; this.atk = null;
    if ((k === 'combo' || k === 'spin') && this.state === 'attack') { // the opening after the dance; a pirouette leaves it dizzy for a moment
      this.state = 'crashed'; this.t = 0; this.openDur = k === 'combo' ? 1.4 : .9; VStory.call('open'); G.toastOnce('gopen', 'It’s open after a combo or a spin — strike now!');
    }
    else { this.state = 'chase'; this.t = 0; this.idle = this.beat() * (this.phase === 3 ? 1 : 2); }
  }
  immune() { return this.state === 'intro' || this.state === 'transition'; }
  hitMods(h, behind) {
    let dm = 1, sm = 1, tag = null;
    if (this.state === 'crashed') { dm = 1.75; sm = 2; tag = 'core'; }
    else if (behind) dm = 1.15;
    return { dm, sm, tag };
  }
  afterHit(h) {
    if (this.phaseCheck()) return;
    if (this.state !== 'broken' && this.stg >= this.d.poise) { this.seq = null; this.atk = null; this.breakPoise(); }
  }
  phaseCheck() {
    const to = this.phase === 1 && this.hp <= this.maxHp * .66 ? 2 : this.phase === 2 && this.hp <= this.maxHp * .33 ? 3 : 0;
    if (!to) return false;
    this.phase = to; this.state = 'transition'; this.t = 0; this.seq = null; this.atk = null; this.stg = 0;
    G.burst(this.x, this.y, 50, '#f2b8e0', 380, 4, 1.1); G.shake(12); Sfx.play('roar');
    G.waves.push({ x: this.x, y: this.y, r: this.r, max: 240, speed: 600, thick: 26, dmg: 0, hit: false, col: '#f2b8e0' });
    if (to === 2) G.banner = { t: 0, title: 'It blooms', sub: 'Faster now — and its petals cut' };
    else { G.banner = { t: 0, title: 'The Glade overgrows', sub: 'Its fastest dance — and the edges are closing in' }; this.overgrow(); }
    VStory.call('phase' + to);
    return true;
  }
  overgrow() { // phase 3: brambles close in around the edge of the Glade
    const idx = [], W = World.W;
    for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + rand(-.2, .2), rr = GLADE.r - 2.2; const cx = GLADE.x + .5 + Math.cos(a) * rr, cy = GLADE.y + .5 + Math.sin(a) * rr;
      if (Math.abs(angDiff(a, -Math.PI / 2 - .3)) < .5) continue; // keep the way you came in clear
      for (let y = Math.floor(cy - 2); y <= cy + 2; y++) for (let x = Math.floor(cx - 2); x <= cx + 2; x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) < 1.6) idx.push(y * W + x); }
    World.tempBrambles(idx, 9999);
  }
  die() { if (this.dead) return; this.dead = true; this.deadT = 0; this.state = 'dead'; G.stats.kills++; if (G.player.lock === this) G.player.lock = null; Sfx.play('roar'); }

  // ── drawing: zones for the current strike, then the duelist itself
  drawTele(g) {
    if (this.dead || this.dormant || this.state !== 'attack') return;
    const it = this.cur(), z = this.zoneOf(it); if (!z) return;
    const k = clamp((G.time - it.from) / Math.max(.05, it.at - it.from), 0, 1);
    g.fillStyle = `rgba(255,74,61,${.07 + .12 * k})`; this.zonePath(g, z); g.fill();
    g.fillStyle = 'rgba(255,74,61,.2)'; this.zonePath(g, z, k); g.fill();
  }
  drawTeleTop(g) {
    if (this.zoneFlash && G.time < this.zoneFlash.until) { const f = (this.zoneFlash.until - G.time) / .3; g.fillStyle = `rgba(255,220,200,${.28 * f})`; this.zonePath(g, this.zoneFlash.z); g.fill(); g.strokeStyle = `rgba(255,255,255,${.9 * f})`; g.lineWidth = 3; g.stroke(); }
    if (this.dead || this.dormant || this.state !== 'attack') return;
    const it = this.cur(), z = this.zoneOf(it); if (!z) return;
    const locked = G.time >= it.at - this.lockT(it), k = clamp((G.time - it.from) / Math.max(.05, it.at - it.from), 0, 1);
    this.zonePath(g, z);
    if (locked) { g.strokeStyle = '#ff5a4a'; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = 'rgba(255,235,225,.55)'; g.lineWidth = 1.2; g.stroke(); }
    else { g.setLineDash([9, 7]); g.strokeStyle = `rgba(255,90,74,${.45 + .45 * k})`; g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    if (it.kind === 'petal') G.drawGapMarks(g, z.cx, z.cy, z.R + 14, this.gaps, k);
  }
  drawBed(g) { // the flowers it tends: a ring of white and pink blooms around where it stands
    const hx = this.home.x, hy = this.home.y;
    for (let k = 0; k < 14; k++) { const a = k / 14 * TAU + .3, r = 34 + (k % 3) * 14, x = hx + Math.cos(a) * r, y = hy + Math.sin(a) * r * .8;
      g.strokeStyle = '#4c7a3c'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y + 6); g.lineTo(x, y); g.stroke();
      g.fillStyle = k % 2 ? '#f2b8e0' : '#f0ece0'; for (let j = 0; j < 5; j++) { const b = j / 5 * TAU; g.beginPath(); g.arc(x + Math.cos(b) * 2.6, y + Math.sin(b) * 2.6, 2, 0, TAU); g.fill(); }
      g.fillStyle = '#e8c860'; g.beginPath(); g.arc(x, y, 1.3, 0, TAU); g.fill(); }
  }
  zonePath(g, z, k = 1) {
    if (z.kind !== 'line') return zonePath(g, z, k);
    const fx = Math.cos(z.face), fy = Math.sin(z.face), L = z.L * k, w = z.w, nx = -fy, ny = fx;
    g.beginPath(); g.moveTo(z.cx + nx * w, z.cy + ny * w); g.lineTo(z.cx + fx * L + nx * w, z.cy + fy * L + ny * w); g.lineTo(z.cx + fx * L - nx * w, z.cy + fy * L - ny * w); g.lineTo(z.cx - nx * w, z.cy - ny * w); g.closePath();
  }
  drawOver(g) {
    if (this.dead || this.dormant) return;
    if (this.state === 'crashed') { g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#7ff7e4'; g.fillText('Open', this.x, this.y - 46); }
    if (this.state === 'broken') { for (let k = 0; k < 3; k++) { const a = G.time * 4 + k * TAU / 3; g.fillStyle = '#7ff7e4'; g.fillRect(this.x + Math.cos(a) * 30 - 2, this.y - 40 + Math.sin(a) * 4 - 2, 4, 4); } }
  }
  draw(g) {
    if (!this.dead || this.deadT < 1.4) this.drawBed(g);
    if (this.dead && this.deadT > 1.4) { // fallen petals, and the second fragment glinting among them
      g.fillStyle = 'rgba(242,184,224,.45)'; for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(this.x + Math.cos(k * 2.4) * 18, this.y + Math.sin(k * 2.4) * 12, 6, 3, k, 0, TAU); g.fill(); }
      if (!Story.q().end2) drawFragment(g, this.x, this.y);
      return;
    }
    const it = this.cur(), wind = it ? clamp((G.time - it.from) / Math.max(.05, it.at - it.from), 0, 1) : 0, fold = this.dead ? clamp(this.deadT / 1.4, 0, 1) : 0;
    g.save(); g.translate(this.x, this.y);
    if (fold) { g.scale(1 - fold * .65, 1 - fold * .65); g.globalAlpha *= 1 - fold * .5; } // it folds in on itself like a flower at dusk
    g.fillStyle = 'rgba(0,0,0,.33)'; g.beginPath(); g.ellipse(0, 12, 24, 10, 0, 0, TAU); g.fill();
    if (this.phase >= 2) { const gr = g.createRadialGradient(0, 0, 6, 0, 0, 50); gr.addColorStop(0, `rgba(242,184,224,${.22 + .1 * Math.sin(G.time * 6)})`); gr.addColorStop(1, 'rgba(242,184,224,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 50, 0, TAU); g.fill(); }
    if (this.dormant) g.globalAlpha *= .9;
    g.rotate(this.face);
    if (this.state === 'stagger' || this.state === 'broken' || this.state === 'crashed') g.rotate(Math.sin(G.time * 24) * .07);
    const dark = this.phase === 3;
    // a cloak of long leaves trailing behind
    g.fillStyle = this.fc(dark ? '#23402a' : '#2c5234'); for (let k = -2; k <= 2; k++) { g.save(); g.rotate(Math.PI + k * .32 + Math.sin(this.anim + k) * .08); g.beginPath(); g.ellipse(18, 0, 20, 5, 0, 0, TAU); g.fill(); g.restore(); }
    g.fillStyle = this.fc('#3d6a44'); g.beginPath(); g.ellipse(-2, 0, 11, 14, 0, 0, TAU); g.fill(); // a slender body
    // the off arm, and the blade arm: drawn back in a wind-up, thrown forward on the strike
    const cut = it && (it.kind === 'cut' || it.kind === 'blink' || it.kind === 'spin'), back = cut || (it && it.kind === 'dash') ? wind : 0;
    g.strokeStyle = this.fc('#4d7a4a'); g.lineWidth = 3; g.beginPath(); g.moveTo(0, -10); g.lineTo(10, -16); g.stroke();
    g.save(); g.translate(2, 10); g.rotate((this.dormant ? .9 + Math.sin(G.time * 1.3) * .15 : -.3) + back * 1.6 - (this.zoneFlash && G.time < this.zoneFlash.until ? 1.1 : 0)); // at rest the blade hangs low, as it tends the flowers
    g.fillStyle = this.fc('#5a3f2a'); g.fillRect(0, -2, 10, 4);
    g.fillStyle = this.fc('#e8f8e8'); g.beginPath(); g.moveTo(9, -2.5); g.lineTo(52, -.5); g.lineTo(56, 0); g.lineTo(52, .5); g.lineTo(9, 2.5); g.fill(); // the blade: a single long thorn
    g.fillStyle = 'rgba(242,184,224,.7)'; g.fillRect(12, -.6, 34, 1.2);
    g.restore();
    // its head: a closed flower that opens as it blooms
    const open = (this.phase === 1 ? .3 : this.phase === 2 ? .7 : 1) * (1 - fold);
    for (let k = 0; k < 6; k++) { const an = k / 6 * TAU + G.time * .4; g.fillStyle = this.fc(k % 2 ? '#f2b8e0' : '#e898c8'); g.beginPath(); g.ellipse(4 + Math.cos(an) * 4 * open, Math.sin(an) * 4 * open, 6 * (.6 + open * .4), 3.2, an, 0, TAU); g.fill(); }
    g.fillStyle = '#fff6d0'; g.beginPath(); g.arc(4, 0, 2.6, 0, TAU); g.fill();
    g.restore();
  }
}

// ── Vance in the Verdant. No HP, no protecting him: in the Glade he keeps to the trees and calls the Gardener's moves.
const VStory = {
  vance: null, runner: null, trap: null, calls: [],
  q() { return Story.q(); },
  reset() { this.vance = null; this.runner = null; this.trap = null; this.calls = []; this.endT = null; },
  busy() { return !!this.trap || (G.save.gardenerDead && !this.q().end2); },
  onRespawn() { this.trap = null; this.calls = []; if (G.player) G.player.held = false; if (this.vance) { const c = this.coverPos(0); Object.assign(this.vance, { x: c.x, y: c.y, cover: 0 }); } },
  update(dt) {
    const S = G.save, q = this.q(), p = G.player; if (!p || p.state === 'dead') return;
    // the Gorge: he splits off, and you watch him go
    if (q.deal && !q.split && G.region && G.region.name === 'The Gorge' && !G.uiOpen && !G.engaged()) {
      q.split = true; G.persist(); const V = Story.vance;
      UI.dialog({ name: 'Vance', role: 'At the edge of the plateau', human: true }, VERDANT.split, () => { this.runner = { x: V.x, y: V.y, face: 0, walk: 0, a: 1, to: { x: T2P(170), y: T2P(86) } }; });
    }
    const R = this.runner; // someone running off
    if (R) { const a = Math.atan2(R.to.y - R.y, R.to.x - R.x), d = Math.hypot(R.to.x - R.x, R.to.y - R.y); R.face = a; const n = Math.min(d, 260 * dt); R.x += Math.cos(a) * n; R.y += Math.sin(a) * n; R.walk += n * .15; if (d < 30) R.a -= dt * 2; if (R.a <= 0) this.runner = null; }
    if (this.trap) this.updTrap(dt);
    if (S.gardenerDead && !q.end2 && !G.uiOpen && !G.dying) { if (this.endT == null) this.endT = 2.2; else if ((this.endT -= dt) <= 0) { this.endT = null; this.ending(); } } // a beat after it falls, he talks (and again after a reload, if you never heard him)
    // the Glade: he's there before you, backed against a tree, watching it
    if (q.rescued && !this.vance && !this.runner && Math.hypot(p.x - T2P(GLADE.x), p.y - T2P(GLADE.y)) < 1100) { const c = this.coverPos(0); this.vance = { x: c.x, y: c.y, face: Math.PI, walk: 0, cover: 0, moveT: 6 }; }
    const V = this.vance; if (!V) return;
    for (const c of this.calls) c.t -= dt; this.calls = this.calls.filter(c => c.t > 0);
    const B = G.boss;
    if (S.gardenerDead) { // it's over: he walks up to you
      const d = dist(V, p); if (d > 56) { const a = angTo(V, p), n = Math.min(d - 56, 150 * dt); V.x += Math.cos(a) * n; V.y += Math.sin(a) * n; V.walk += n * .15; } V.face = angTo(V, p); return;
    }
    if (G.bossActive && (V.moveT -= dt) <= 0) { V.moveT = rand(6, 9); V.cover = (V.cover + 1 + Math.floor(Math.random() * 2)) % 4; } // he moves between the trees
    const c = this.coverPos(V.cover), d = Math.hypot(c.x - V.x, c.y - V.y);
    if (d > 6) { const a = Math.atan2(c.y - V.y, c.x - V.x), n = Math.min(d, 190 * dt); V.x += Math.cos(a) * n; V.y += Math.sin(a) * n; V.walk += n * .15; V.face = a; }
    else if (B && B.type === 'gardener' && !B.dead) V.face = angTo(V, B);
  },
  coverPos(i) { const a = [.6, 2.0, 3.6, 5.2][i], r = 6.6; return { x: T2P(GLADE.x) + Math.cos(a) * r * TILE, y: T2P(GLADE.y) + Math.sin(a) * r * TILE }; },
  // walking into the Glade starts the fight (the first time, he talks first)
  enterGlade() {
    const q = this.q();
    if (!q.gladeIntro) { q.gladeIntro = true; G.persist(); UI.dialog({ name: 'Vance', role: 'In the Glade', human: true }, VERDANT.glade, () => G.startBoss()); return; }
    G.startBoss();
  },
  call(kind) { const L = VERDANT.calls[kind]; if (!L || !this.vance) return; this.calls = [{ text: pick(L), t: 1.6 }]; },
  // the Lasher Matriarch, at half health: vines pin you, and Vance cuts you out
  startTrap(m) {
    const q = this.q(); if (q.rescued) return;
    const p = G.player; p.held = true; p.state = 'free'; p.atk = null; p.vx = p.vy = 0; this.trap = { t: 0, m, phase: 'held', vx: p.x - 520, vy: p.y + 40 };
    m.state = 'stagger'; m.t = 0; m.stagDur = 999; m.atk = null;
    for (const e of G.enemies) if (e !== m && !e.dead && e.region === m.region && e.state !== 'idle') { e.state = 'stagger'; e.t = 0; e.stagDur = 4; e.atk = null; }
    G.banner = { t: 0, title: 'Trapped', sub: 'The vines won’t give' }; G.shake(10); Sfx.play('roar');
  },
  updTrap(dt) {
    const T = this.trap, p = G.player; T.t += dt;
    if (T.slash) T.slash.t += dt;
    if (T.phase === 'held' && T.t > 2) T.phase = 'run';
    if (T.phase === 'run') { const a = Math.atan2(p.y - T.vy, p.x - T.vx), d = Math.hypot(p.x - T.vx, p.y - T.vy); T.face = a; T.walk = (T.walk || 0) + dt * 60; T.vx += Math.cos(a) * Math.min(d, 520 * dt); T.vy += Math.sin(a) * Math.min(d, 520 * dt);
      if (d < 46) { // the machete: one slash, and the vines fall away
        T.phase = 'cut'; T.slash = { t: 0, a }; T.cutT = 0; p.held = false;
        G.burst(p.x, p.y, 34, '#7fb05a', 280, 3, .8); G.ring(p.x, p.y, 54, '#ffffff'); Sfx.play('finisher'); G.shake(8);
      } }
    if (T.phase === 'cut' && (T.cutT += dt) > .7 && !T.talked) { T.talked = true; Sfx.play('roar'); // the Matriarch screams; he's already moving
      UI.dialog({ name: 'Vance', role: 'Out of nowhere', human: true }, VERDANT.rescue, () => {
        this.q().rescued = true; G.persist(); T.m.state = 'stagger'; T.m.t = 0; T.m.stagDur = .4;
        this.runner = { x: T.vx, y: T.vy, face: 0, walk: 0, a: 1, to: { x: T2P(258), y: T2P(60) } }; this.trap = null;
      }); }
  },
  ending() {
    const q = this.q(); if (q.end2) return;
    UI.dialog({ name: 'Vance', role: 'In the Glade', human: true }, VERDANT.ending, () => { q.end2 = true; G.persist(); G.perkPending = G.save.sp > 0 ? .8 : 0; G.endPending = 'verdant'; }); // the skill tree, then the end screen
  },
  draw(g, vis) {
    const GUN = Story.VANCE_GUN, R = this.runner;
    if (R && vis(R, 80)) { g.save(); g.globalAlpha = clamp(R.a, 0, 1); Story.drawHuman(g, R.x, R.y, R.face, R.walk, GUN); g.restore(); }
    const T = this.trap, p = G.player;
    if (T) {
      if (T.phase !== 'cut') { g.strokeStyle = '#4a7a3a'; g.lineWidth = 5; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.beginPath(); g.moveTo(p.x + Math.cos(a) * 60, p.y + Math.sin(a) * 60); g.quadraticCurveTo(p.x + Math.cos(a + .8) * 30, p.y + Math.sin(a + .8) * 30, p.x + Math.cos(a + 1.4) * 10, p.y + Math.sin(a + 1.4) * 10); g.stroke(); } } // vines wrapped tight around you
      else { const u = clamp(T.cutT / .6, 0, 1); g.strokeStyle = `rgba(74,122,58,${1 - u})`; g.lineWidth = 4; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, r = 30 + u * 40; g.beginPath(); g.moveTo(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r + u * 20); g.lineTo(p.x + Math.cos(a + .4) * (r + 14), p.y + Math.sin(a + .4) * (r + 14) + u * 26); g.stroke(); } } // cut, falling away
      if (T.phase !== 'held') Story.drawHuman(g, T.vx, T.vy, T.face || 0, T.walk || 0, GUN);
      if (T.slash && T.slash.t < .25) { const k = T.slash.t / .25; g.strokeStyle = `rgba(255,255,255,${1 - k})`; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(T.vx, T.vy, 40, T.slash.a - 1.2 + k * .6, T.slash.a + 1.2); g.stroke(); g.lineCap = 'butt'; } // the machete's arc
    }
    const V = this.vance;
    if (V && vis(V, 80)) {
      Story.drawHuman(g, V.x, V.y, V.face, V.walk, GUN);
      g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb26b'; g.fillText('Vance', V.x, V.y - 22);
      const c = this.calls[0]; if (c) { g.font = '700 15px "Chakra Petch",sans-serif'; const tw = g.measureText(c.text).width + 14; g.fillStyle = 'rgba(20,14,12,.82)'; g.fillRect(V.x - tw / 2, V.y - 60, tw, 22); g.fillStyle = '#ffd9a0'; g.fillText(c.text, V.x, V.y - 44); }
    }
  }
};
// a map fragment: a sliver of etched metal, glinting
function drawFragment(g, x, y) {
  const t = G.time, p = .5 + .5 * Math.sin(t * 4);
  const gr = g.createRadialGradient(x, y, 1, x, y, 26); gr.addColorStop(0, `rgba(255,220,150,${.35 + .25 * p})`); gr.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = gr; g.fillRect(x - 26, y - 26, 52, 52);
  g.fillStyle = '#b8b0a0'; g.beginPath(); g.moveTo(x - 8, y + 3); g.lineTo(x - 2, y - 7); g.lineTo(x + 9, y - 3); g.lineTo(x + 4, y + 6); g.closePath(); g.fill();
  g.strokeStyle = '#6a6458'; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 4, y); g.lineTo(x + 5, y - 2); g.moveTo(x - 2, y + 3); g.lineTo(x + 3, y + 2); g.stroke(); // the etching
  const s = 4 + 5 * p; g.strokeStyle = `rgba(255,250,230,${.5 + .5 * p})`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 5 - s, y - 4); g.lineTo(x + 5 + s, y - 4); g.moveTo(x + 5, y - 4 - s); g.lineTo(x + 5, y - 4 + s); g.stroke(); // the glint
}
// the Matriarch's half-health turn is when the vines take you
{ const enterP2 = Enemy.prototype.enterP2; Enemy.prototype.enterP2 = function () { enterP2.call(this); if (this.type === 'matriarch') VStory.startTrap(this); }; }
