'use strict';
// ── Enemies: shared state machine (idle → chase → attack windup/active/recovery), poise and stagger
class Enemy {
  constructor(type, x, y) {
    const d = ENEMY_DEFS[type];
    this.type = type; this.d = d; this.x = x; this.y = y; this.home = { x, y }; this.r = d.r;
    this.boundT = 0;
    this.hp = d.hp; this.maxHp = d.hp; this.stg = 0; this.stgT = 0; this.unbal = false;
    this.state = 'idle'; this.t = 0; this.face = rand(0, TAU); this.vx = 0; this.vy = 0;
    this.cds = {}; this.atk = null; this.steps = null; this.step = 0; this.hitDone = false; this.fired = false;
    this.flash = 0; this.dead = false; this.deadT = 0; this.dormant = false; this.strafe = Math.random() < .5 ? 1 : -1;
    this.think = rand(0, .3); this.lastSeen = 0; this.lx = x; this.ly = y; this.anim = rand(0, 9); this.showBar = 0; this.stagDur = .5;
  }
  wmul() { return this.p2 ? .85 : 1; }
  get name() { return this.d.name; }
  tgt() { const d = G.decoy; return d && this.lure === d ? d : G.player; } // Afterimage: lured enemies go for the echo
  spd() { return this.d.speed * (this.p2 ? this.d.phase2.speed : 1) * (this.boundT > 0 ? .45 : 1); }
  attackList() { return this.p2 ? this.d.attacks.concat(this.d.phase2.attacks) : this.d.attacks; }
  enterP2() { // half-health turn: like the Excavator's armour break, in miniature
    const P2 = this.d.phase2; this.p2 = true; this.atk = null; this.stg = 0; this.unbal = false;
    this.state = 'stagger'; this.t = 0; this.stagDur = .9; if (P2.breakShield) this.shieldBroken = true;
    G.ring(this.x, this.y, this.r + 50, '#ff9a3c'); G.burst(this.x, this.y, P2.breakShield ? 30 : 18, P2.breakShield ? '#8a929a' : '#ff9a3c', 300, 3, .8);
    G.shake(8); Sfx.play('break'); G.num(this.x, this.y - this.r - 26, P2.label, '#ff9a3c');
    G.toastOnce('p2', 'Wounded elites change tactics at half health — watch for new attacks.');
  }
  crashStun(d) { // stalled after hitting a wall or whiffing: open to punishment
    if (this.trailT) { World.tempBrambles([...this.trailT], 7); this.trailT = null; }
    if (this.atk) this.cds[this.atk.id] = this.atk.cd;
    this.state = 'crashed'; this.t = 0; this.crashDur = d; this.atk = null; this.vx = this.vy = 0;
    if (dist(this, G.player) < 700) { G.shake(5); Sfx.play('armor'); }
    G.burst(this.x, this.y, 10, '#a07850', 160, 3, .5);
    G.toastOnce('exposed', 'It stalled — exposed! Hit it hard while it recovers.');
  }
  fc(c) { return this.flash > 0 ? '#fff' : c; }
  aggro() {
    if (this.state !== 'idle' && this.state !== 'return') return;
    this.state = 'chase'; this.t = 0; this.lastSeen = 0;
    if (this.d.mini && !this.announced) { this.announced = true; G.banner = { t: 0, title: this.name, sub: 'Guardian of ' + (this.region || 'the Frontier') }; Sfx.play('roar'); }
    for (const o of G.enemies) if (o !== this && !o.dead && !o.d.boss && o.state === 'idle' && dist(o, this) < 230) { o.state = 'chase'; o.t = 0; }
  }
  threat() { // agile enemies hop away from slow, committed swings
    if (this.state !== 'chase' || (this.cds.hop || 0) > 0 || Math.random() < .35) return;
    const a = angTo(G.player, this) + rand(-.8, .8);
    this.state = 'hop'; this.t = 0; this.vx = Math.cos(a) * 420 * PACE.lunge; this.vy = Math.sin(a) * 420 * PACE.lunge; this.cds.hop = 2.2;
  }

  update(dt) {
    if (this.dead) { this.deadT += dt; return; }
    if (this.flash > 0) this.flash -= dt;
    if (this.markT > 0) this.markT -= dt;
    if (this.showBar > 0) this.showBar -= dt;
    for (const k in this.cds) this.cds[k] -= dt;
    if (this.boundT > 0) this.boundT -= dt;
    this.stgT -= dt;
    if (this.stgT <= 0 && this.state !== 'broken') { this.stg = Math.max(0, this.stg - this.d.poise * .35 * dt); if (this.stg < this.d.poise * .5) this.unbal = false; }
    this.t += dt;
    if (this.hop && this.state !== 'attack') this.hop = 0; // a leap cut short mid-air comes back down
    const p = G.player, D = this.d; let tv = null;
    switch (this.state) {
      case 'wrapped': this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt); if (this.boundT <= 0) { this.state = 'chase'; this.t = 0; } break;
      case 'idle': {
        if (p.state !== 'dead' && !G.safeAt(p.x, p.y) && dist(this, p) < D.aggro && World.los(this.x, this.y, p.x, p.y)) { this.aggro(); break; }
        const dh = dist(this, this.home);
        if (dh > 10) { const a = angTo(this, this.home); tv = { x: Math.cos(a) * D.speed * .5, y: Math.sin(a) * D.speed * .5 }; this.face = turnTo(this.face, a, dt * 4); }
        else if (Math.random() < dt * .3) this.face += rand(-1, 1);
        break;
      }
      case 'return': {
        const dh = dist(this, this.home), a = angTo(this, this.home);
        if (dh < 12 || this.d.rooted) { this.state = 'idle'; this.hp = this.maxHp; this.stg = 0; this.unbal = false; this.p2 = false; this.shieldBroken = false; this.cds = {}; break; } // a full reset, phase and shield included
        if (p.state !== 'dead' && !G.safeAt(p.x, p.y) && dist(this, p) < D.aggro * .6 && World.los(this.x, this.y, p.x, p.y) && dist(this, this.home) < D.leash * .8) { this.state = 'chase'; this.lastSeen = 0; break; }
        const dir = this.steer(a); tv = { x: Math.cos(dir) * D.speed, y: Math.sin(dir) * D.speed }; this.face = turnTo(this.face, a, dt * 5);
        break;
      }
      case 'chase': tv = this.chase(dt); break;
      case 'attack': this.updAttack(dt); break;
      case 'stagger': if (this.t >= this.stagDur) { this.state = 'chase'; this.t = 0; } break;
      case 'broken': if (this.t >= 2.6) { this.state = 'chase'; this.t = 0; this.stg = 0; this.unbal = false; } break;
      case 'hop': if (this.t >= .3) { this.state = 'chase'; this.t = 0; } break;
      case 'crashed': if (this.t >= this.crashDur) { this.state = 'chase'; this.t = 0; } break;
    }
    if (tv) { const k = 1 - Math.exp(-10 * dt); this.vx = lerp(this.vx, tv.x, k); this.vy = lerp(this.vy, tv.y, k); }
    else if (this.state !== 'attack') { const k = Math.exp(-8 * dt); this.vx *= k; this.vy *= k; }
    this.bumped = World.move(this, this.vx * dt, this.vy * dt);
    this.anim += dt * (2 + Math.hypot(this.vx, this.vy) / 14);
  }

  steer(dir) {
    const L = this.r + 20;
    for (const o of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) { const a = dir + o * this.strafe; if (!World.solidPx(this.x + Math.cos(a) * L, this.y + Math.sin(a) * L)) return a; }
    return dir;
  }

  chase(dt) {
    const p = G.player, q = this.tgt(), D = this.d, d = dist(this, q), a = angTo(this, q);
    const sees = World.los(this.x, this.y, q.x, q.y);
    if (sees) { this.lastSeen = 0; this.lx = q.x; this.ly = q.y; } else this.lastSeen += dt;
    if (p.state === 'dead' || dist(this, this.home) > D.leash || this.lastSeen > 4 || G.safeAt(p.x, p.y)) { this.state = 'return'; return null; }
    const goal = sees ? a : Math.atan2(this.ly - this.y, this.lx - this.x);
    this.face = turnTo(this.face, goal, dt * D.turn);
    this.think -= dt;
    if (sees && this.think <= 0) {
      this.think = rand(.08, .2);
      for (const k of this.attackList()) {
        if ((this.cds[k.id] || 0) > 0 || d > k.range || d < (k.min || 0) || Math.abs(angDiff(this.face, a)) > .9) continue;
        this.startAttack(k); return null;
      }
    }
    let dir = goal, sp = this.spd();
    if (sees) {
      if (D.ranged) { if (d < D.pref - 70) dir = a + Math.PI; else if (d < D.pref + 50) { dir = a + Math.PI / 2 * this.strafe; sp *= .5; } }
      else if (d < D.pref) { dir = a + Math.PI / 2 * this.strafe; sp *= .45; }
      else if (D.agile && d < D.pref + 70) { dir = a + Math.PI / 2.4 * this.strafe; sp *= .8; }
    }
    if (Math.random() < dt * .4) this.strafe *= -1;
    dir = this.steer(dir);
    return { x: Math.cos(dir) * sp, y: Math.sin(dir) * sp };
  }

  startAttack(k) {
    this.atk = k; this.steps = k.steps || [k]; this.step = 0; this.t = 0; this.hitDone = false; this.fired = false; this.nmDone = false; this.state = 'attack';
    this.gaps = G.makeGaps(3);
    if (dist(this, G.player) < 700) Sfx.play(this.steps[0].red ? 'telered' : 'tele');
  }
  endAttack() { if (this.trailT) { World.tempBrambles([...this.trailT], 7); this.trailT = null; } this.cds[this.atk.id] = this.atk.cd; this.atk = null; this.state = 'chase'; this.t = 0; this.think = rand(.15, .4); }

  updAttack(dt) {
    const s = this.steps[this.step], p = G.player, w = s.w * this.wmul(), T = this.t;
    if (T < w) {
      const trk = (s.red || s.lockAim) && T > w - .22 ? 0 : (s.track ?? 5); // big attacks commit their aim just before landing
      const q = this.tgt(); this.face = turnTo(this.face, angTo(this, q), dt * trk);
      this.vx *= .85; this.vy *= .85;
      if (s.leap && T < w - .3) { const a = angTo(this, q), d = Math.min(dist(this, q), s.range); this.lx = this.x + Math.cos(a) * d; this.ly = this.y + Math.sin(a) * d; this.landed = false; }
    } else if (T < w + s.a) {
      if (!this.fired) { this.fired = true; this.lsx = this.x; this.lsy = this.y; this.onActive(s); if (!s.proj && !s.summon && !s.rockfall) this.zoneFlash = { z: this.zoneOf(s), until: G.time + .3 }; }
      if (s.crash && this.bumped) { this.crashStun(s.crash); return; }
      if (s.leap) { const k = clamp((T - w) / s.a, 0, 1), tx = lerp(this.lsx, this.lx, k), ty = lerp(this.lsy, this.ly, k); this.vx = (tx - this.x) / Math.max(dt, .001); this.vy = (ty - this.y) / Math.max(dt, .001); this.hop = Math.sin(k * Math.PI); }
      else if (s.lunge) { const k = 1 - (T - w) / s.a; this.vx = Math.cos(this.face) * s.lunge * (.4 + .6 * k); this.vy = Math.sin(this.face) * s.lunge * (.4 + .6 * k); }
      if (!this.hitDone && !s.proj && !s.leap && !s.summon && !s.rockfall && this.shapeHits(s, p)) {
        this.hitDone = true; const r = G.hitPlayer(this, { dmg: s.dmg, red: !!s.red, kb: s.pull ? 0 : s.kb || (s.red ? 320 : 200), owner: this });
        if (s.pull && r === 'hit') G.snare(this, s); // a snare drags you in and roots you
      }
      if (s.trail && s.lunge) { const tx = Math.floor((this.x - Math.cos(this.face) * this.r * 1.6) / TILE), ty = Math.floor((this.y - Math.sin(this.face) * this.r * 1.6) / TILE); (this.trailT || (this.trailT = new Set())).add(ty * World.W + tx); }
      if (G.decoy && !s.proj && !s.leap && !s.summon && !s.rockfall && this.shapeHits(s, G.decoy)) G.popDecoy();
    } else if (T < w + s.a + s.r) {
      this.vx *= .8; this.vy *= .8;
      if (this.trailT) { World.tempBrambles([...this.trailT], 7); this.trailT = null; } // a Thornback's charge leaves brambles where it ran
      if (!this.nmDone) { this.nmDone = true; if (!this.hitDone && !s.proj && !s.summon && !s.rockfall && this.nearMiss(s, p)) G.nearMiss(); }
      if (s.leap && !this.landed) {
        this.landed = true; this.hop = 0; this.vx = this.vy = 0;
        if (Math.hypot(p.x - this.x, p.y - this.y) <= s.radius + p.r * .5) { this.hitDone = true; G.hitPlayer(this, { dmg: s.dmg, red: true, kb: 360, owner: this }); }
        if (G.decoy && Math.hypot(G.decoy.x - this.x, G.decoy.y - this.y) <= s.radius) G.popDecoy();
        G.burst(this.x, this.y, 26, '#a07850', 280, 3, .8); G.ring(this.x, this.y, s.radius, '#ffb38a');
        if (s.wave) G.waves.push({ x: this.x, y: this.y, r: s.radius, max: s.wave.max, speed: s.wave.speed, thick: 18, dmg: s.wave.dmg, hit: false, col: '#ffb38a', gaps: this.gaps });
        if (dist(this, p) < 700) { G.shake(10); Sfx.play('slam'); }
      }
      if (s.whiff && !this.hitDone && T >= w + s.a + .05) { this.crashStun(s.whiff); return; }
    }
    else {
      this.step++;
      if (this.step < this.steps.length) { this.t = 0; this.hitDone = false; this.fired = false; this.nmDone = false; }
      else this.endAttack();
    }
  }
  nearMiss(s, p) { // would a slightly bigger version of this attack have hit? then it was a close call
    if (p.state === 'dead') return false;
    if (s.leap) return Math.hypot(p.x - this.x, p.y - this.y) <= s.radius + 70;
    if (s.shape === 'circle') { const cx = this.x + Math.cos(this.face) * (s.offset || 0), cy = this.y + Math.sin(this.face) * (s.offset || 0); return Math.hypot(p.x - cx, p.y - cy) <= s.radius + 70; }
    const d = dist(this, p); return d <= (s.reach || 40) + this.r + p.r + 70 && Math.abs(angDiff(this.face, angTo(this, p))) <= (s.arc || 1.5) / 2 + .6;
  }
  shapeHits(s, p) {
    if (s.shape === 'circle') { const cx = this.x + Math.cos(this.face) * (s.offset || 0), cy = this.y + Math.sin(this.face) * (s.offset || 0); return Math.hypot(p.x - cx, p.y - cy) <= s.radius + p.r * .5; }
    const d = dist(this, p); if (d > s.reach + this.r + p.r) return false;
    return Math.abs(angDiff(this.face, angTo(this, p))) <= s.arc / 2 + Math.atan2(p.r, Math.max(d, 1));
  }
  onActive(s) {
    const near = dist(this, G.player) < 700;
    if (s.summon) {
      const S = s.summon, mine = G.enemies.filter(e => !e.dead && e.mother === this).length;
      for (let i = 0; i < Math.min(S.n, S.cap - mine); i++) {
        const a = rand(0, TAU), c = S.near ? G.player : this, d = S.near ? rand(110, 190) : this.r + 24, x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
        if (World.solidPx(x, y)) continue;
        const m = new Enemy(S.type, x, y); m.mother = this; m.minion = true; m.region = this.region; m.state = 'chase'; m.xpMul = .2; G.enemies.push(m);
        G.burst(x, y, 10, this.d.ichor, 140, 2, .5);
      }
      if (near) Sfx.play('spit');
      return;
    }
    if (s.rockfall) { G.rockfall(this.tgt(), s.rockfall, s.dmg, this); if (near) Sfx.play('roar'); return; }
    if (s.proj) {
      const p = this.tgt(), a0 = Math.atan2(p.y - this.y, p.x - this.x); // aimed at where you are now, no leading
      for (let v = 0; v < (s.volley || 1); v++) { const a = a0 + (v - ((s.volley || 1) - 1) / 2) * (s.spread || 0);
      G.projs.push({ x: this.x + Math.cos(a) * this.r, y: this.y + Math.sin(a) * this.r, vx: Math.cos(a) * s.proj.speed, vy: Math.sin(a) * s.proj.speed, r: s.proj.r, life: s.proj.life || 2.2, owner: 'e', src: this, dmg: s.dmg, red: !!s.red, col: s.proj.col }); }
      if (near) Sfx.play('spit');
    } else if (s.slam) {
      const cx = this.x + Math.cos(this.face) * (s.offset || 0), cy = this.y + Math.sin(this.face) * (s.offset || 0);
      if (near) { G.shake(8); Sfx.play('slam'); }
      G.burst(cx, cy, 20, '#a07850', 240, 3, .7); G.ring(cx, cy, s.radius || 120, '#ffb38a');
      if (s.wave) G.waves.push({ x: cx, y: cy, r: s.radius, max: s.wave.max, speed: s.wave.speed, thick: 18, dmg: s.wave.dmg, hit: false, col: '#ffb38a', gaps: this.gaps });
    } else if (near) Sfx.play('eswing');
  }

  hitMods(h, behind, front) {
    let dm = 1, sm = 1, tag = null;
    if (this.boundT > 0 && h.from === G.player) { // wrapped by the whip: a heavy blow on it is the punish
      this.boundT = 0; if (this.state === 'wrapped') { this.state = 'stagger'; this.t = 0; this.stagDur = .35; }
      return h.kinetic ? { dm: WRAP.punish, sm: WRAP.punishStg, tag: 'punish' } : { dm: WRAP.other, sm: 1.3, tag: null };
    }
    if (this.state === 'crashed') return { dm: 1.75, sm: 2, tag: 'core' };
    if (this.d.shield && !this.shieldBroken && front && this.state !== 'broken' && this.state !== 'stagger') {
      if (h.ranged) { dm = 0; sm = .2; } else if (h.kinetic) { dm = .6; sm = 1.4; } else { dm = .15; sm = .3; }
      tag = 'shield';
    }
    if (behind) dm *= this.d.shield ? 1.3 : 1.15;
    return { dm, sm, tag };
  }
  armor() { return this.p2 && this.d.phase2.armor !== undefined ? this.d.phase2.armor : this.d.armor; }
  takeHit(h) {
    if (this.dead || this.dormant) return;
    if (this.state === 'idle' || this.state === 'return') this.aggro();
    if (this.immune()) { this.showBar = 4; G.num(this.x, this.y - this.r - 8, 'Immune', '#a9b4c0'); Sfx.play('armor'); return; }
    const wind = this.state === 'attack' && !!this.steps && this.t < this.steps[this.step].w * this.wmul(); // mid wind-up?
    const fa = Math.abs(angDiff(this.face, Math.atan2(h.from.y - this.y, h.from.x - this.x)));
    const m = this.hitMods(h, fa > 2.1, fa < 1.05);
    let dmg = h.dmg * m.dm, stg = h.stg * m.sm;
    const arm = this.armor(); if (arm > 0) dmg *= 1 - arm * (1 - (h.pen ?? .3));
    if (h.fast && this.d.agile) dmg *= 1.25;
    if (h.backstab) dmg *= 1.5;
    if (this.state === 'broken') dmg *= 1.25;
    dmg = Math.max(m.dm > 0 ? 1 : 0, Math.round(dmg));
    const armored = m.tag === 'shield' || (arm > .2 && (h.pen ?? .3) < .5);
    this.hp -= dmg; this.flash = .1; this.showBar = 4;
    G.num(this.x + rand(-6, 6), this.y - this.r - 8, m.tag === 'core' || m.tag === 'punish' ? dmg + '!' : dmg, m.tag === 'punish' ? '#ffd27a' : m.tag === 'core' ? '#7ff7e4' : armored ? '#a9b4c0' : '#fff6e0');
    if (m.tag === 'punish') { G.num(this.x, this.y - this.r - 30, 'Punish', '#ffd27a'); G.ring(this.x, this.y, this.r + 22, '#ffd27a'); G.shake(8); G.hitstop = Math.max(G.hitstop, .12); }
    Sfx.play(m.tag === 'core' || m.tag === 'punish' ? 'core' : armored ? 'armor' : 'hit');
    G.burst(h.from.x * .3 + this.x * .7, h.from.y * .3 + this.y * .7, armored ? 6 : 8, armored ? '#ffe2a8' : this.d.ichor, 200, 2, .35);
    if (m.tag === 'shield' && !h.kinetic && !h.ranged) G.toastOnce('shield', 'The shield absorbs frontal attacks. Get behind it — or bring something heavy.');
    if (armored && m.tag !== 'shield' && h.pen < .3) G.toastOnce('armor', 'Your weapon barely scratches this armour.');
    this.stg += stg; this.stgT = 2;
    if (this.hp <= 0) { h.interrupted = wind; this.die(); return; }
    this.afterHit(h);
    h.interrupted = wind && this.state !== 'attack'; // read by Ricochet
  }
  immune() { return false; }
  phaseCheck() { // half-health turn; true if it happened
    if (this.d.phase2 && !this.p2 && this.hp <= this.maxHp * this.d.phase2.at) { this.enterP2(); return true; }
    return false;
  }
  afterHit(h) {
    if (this.phaseCheck()) return;
    if (this.state === 'broken' || this.state === 'crashed') return;
    if (this.stg >= this.d.poise) { this.breakPoise(); return; }
    if (!this.unbal && this.stg >= this.d.poise * .5) { this.unbal = true; this.interrupt(.45); return; }
    if (h.ranged && !this.d.mini && this.state === 'attack' && this.steps && this.t < this.steps[this.step].w * this.wmul()) { this.interrupt(.55); G.num(this.x, this.y - this.r - 24, 'Interrupted', '#8ff7ff'); G.toastOnce('interrupt', 'A pistol shot during a wind-up interrupts the attack.'); return; }
    if (this.d.light && this.state !== 'attack') this.interrupt(.25);
    if (this.d.light && !h.ranged && !this.d.rooted) { const a = Math.atan2(this.y - h.from.y, this.x - h.from.x); this.vx += Math.cos(a) * 60; this.vy += Math.sin(a) * 60; } // small knockback, so the next hit in a chain still connects
  }
  breakPoise() {
    this.state = 'broken'; this.t = 0; this.stg = this.d.poise; this.atk = null;
    G.ring(this.x, this.y, this.r + 30, '#7ff7e4'); Sfx.play('break');
  }
  interrupt(dur) { this.state = 'stagger'; this.t = 0; this.stagDur = dur; this.atk = null; }
  takeFinisher(dmg) {
    if (this.dead || this.dormant) return;
    this.finishing = true;
    this.hp -= Math.round(dmg); this.flash = .2; this.showBar = 4;
    G.num(this.x, this.y - this.r - 14, Math.round(dmg), '#7ff7e4');
    G.burst(this.x, this.y, 26, this.d.ichor, 300, 3, .7);
    this.stg = 0; this.unbal = false;
    if (this.hp <= 0) this.die(); else { this.state = 'stagger'; this.t = 0; this.stagDur = .6; this.phaseCheck(); }
    this.finishing = false;
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.deadT = 0; this.state = 'dead';
    G.addXp(Math.round(this.d.xp * (this.xpMul || 1))); G.stats.kills++;
    if (this.d.mini) {
      G.save.minis[this.type] = true; G.persist();
      for (const m of G.enemies) if (m.mother === this && !m.dead) m.die();
      G.save.sp = (G.save.sp || 0) + 1; G.persist();
      G.banner = { t: 0, title: this.name + ' defeated', sub: 'Skill point earned' }; G.shake(12); G.ring(this.x, this.y, 120, '#ffd27a'); Story.onMini(this.type);
      G.perkPending = 1.4;
    }
    G.burst(this.x, this.y, 22, this.d.ichor, 260, 3, .8); Sfx.play('kill');
    G.decal(this.x, this.y, this.r * 1.5, this.d.ichor);
    if (G.player.lock === this) G.player.lock = null;
  }

  // ── Drawing
  // ── Red zones. zoneOf() is the attack's true hit area, built from the same numbers shapeHits() uses:
  // a lunge sweeps its arc forward along the lunge, so the zone is the arc stretched along that path.
  zoneOf(s) {
    if (s.leap) return { kind: 'circle', cx: this.lx, cy: this.ly, R: s.radius };
    if (s.shape === 'circle') return { kind: 'circle', cx: this.x + Math.cos(this.face) * (s.offset || 0), cy: this.y + Math.sin(this.face) * (s.offset || 0), R: s.radius };
    const act = this.state === 'attack' && this.t >= s.w * this.wmul();
    return { kind: 'sector', cx: act ? this.lsx : this.x, cy: act ? this.lsy : this.y, face: this.face, R: s.reach + this.r, h: Math.min(s.arc, TAU) / 2, T: s.lunge ? .7 * s.lunge * s.a : 0 };
  }
  teleStep() { // the attack step whose zone should be shown now, or null
    if (this.dead || this.state !== 'attack' || !this.steps) return null;
    const s = this.steps[this.step], w = s.w * this.wmul();
    if (this.t > w + s.a || s.proj || s.special || s.summon || s.rockfall) return null;
    return s;
  }
  // under the sprites: the fill, and an inner fill that grows to the edge as the wind-up runs out
  drawTele(g) {
    const s = this.teleStep(); if (!s) return;
    const w = s.w * this.wmul(), k = clamp(this.t / w, 0, 1), act = this.t >= w, z = this.zoneOf(s);
    g.fillStyle = `rgba(255,74,61,${act ? .3 : .07 + .08 * k})`; zonePath(g, z); g.fill();
    if (!act) { g.fillStyle = 'rgba(255,74,61,.2)'; zonePath(g, z, k); g.fill(); }
  }
  // above the sprites and the darkness: the outline (dashed while it can still turn, solid once its aim is locked),
  // a ghost of the enemy where a lunge or leap ends, and the flash of the hit itself
  drawTeleTop(g) {
    if (this.zoneFlash && G.time < this.zoneFlash.until) { const f = (this.zoneFlash.until - G.time) / .3; g.fillStyle = `rgba(255,220,200,${.28 * f})`; zonePath(g, this.zoneFlash.z); g.fill(); g.strokeStyle = `rgba(255,255,255,${.9 * f})`; g.lineWidth = 3; g.stroke(); }
    const s = this.teleStep(); if (!s) return;
    const w = s.w * this.wmul(), k = clamp(this.t / w, 0, 1), act = this.t >= w, z = this.zoneOf(s);
    const locked = act || ((s.red || s.lockAim || s.leap) && this.t > w - .22) || !(s.track ?? 5);
    zonePath(g, z);
    if (locked) { g.strokeStyle = '#ff5a4a'; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = 'rgba(255,235,225,.55)'; g.lineWidth = 1.2; g.stroke(); }
    else { g.setLineDash([9, 7]); g.strokeStyle = `rgba(255,90,74,${.45 + .45 * k})`; g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    if (s.wave) G.drawGapMarks(g, z.cx, z.cy, z.R + 14, this.gaps, k);
    // where the attacker ends up: a lunge carries it to the far end of its zone, a leap lands in the circle
    const far = s.leap ? { x: this.lx, y: this.ly } : z.kind === 'sector' && z.T > 30 ? { x: z.cx + Math.cos(z.face) * z.T, y: z.cy + Math.sin(z.face) * z.T } : null;
    if (far && !act) { g.save(); g.globalAlpha = .22 + .2 * k; g.translate(far.x, far.y); g.rotate(this.face); this['draw_' + this.type](g, 0, false, null); g.restore(); }
  }
  drawOver(g) {
    if (this.dead) return;
    const p = G.player;
    if (this.state === 'attack' && this.steps) {
      const s = this.steps[this.step], w = s.w * this.wmul();
      if (this.t < w && (this.t < .25 || w - this.t < .18)) {
        const y = this.y - this.r - 16, c = '#ff4a3d';
        g.fillStyle = c; g.beginPath(); g.moveTo(this.x, y - 7); g.lineTo(this.x + 5, y); g.lineTo(this.x, y + 7); g.lineTo(this.x - 5, y); g.fill();
        g.strokeStyle = c; g.globalAlpha = .5; g.lineWidth = 2; g.beginPath(); g.arc(this.x, y, 10 + (this.t * 30) % 8, 0, TAU); g.stroke(); g.globalAlpha = 1;
      }
    }
    if (this.state === 'broken') {
      for (let k = 0; k < 3; k++) { const a = G.time * 4 + k * TAU / 3; g.fillStyle = '#7ff7e4'; g.fillRect(this.x + Math.cos(a) * (this.r + 6) - 2, this.y - this.r - 10 + Math.sin(a) * 4 - 2, 4, 4); }
      if (dist(this, p) < G.finRange(this)) { g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#7ff7e4'; g.fillText('F  finisher', this.x, this.y + this.r + 22); }
    }
    if (this.state === 'crashed') {
      for (let k = 0; k < 3; k++) { const a = G.time * 5 + k * TAU / 3; g.fillStyle = '#ffd27a'; g.fillRect(this.x + Math.cos(a) * (this.r + 6) - 2, this.y - this.r - 10 + Math.sin(a) * 4 - 2, 4, 4); }
      g.font = '700 13px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#7ff7e4'; g.fillText('Exposed', this.x, this.y - this.r - 18);
    }
    if (this.markT > 0) { // Mark reticle
      const R = this.r + 10, a = G.time * 3; g.strokeStyle = '#ffd27a'; g.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const b = a + i * TAU / 4; g.beginPath(); g.moveTo(this.x + Math.cos(b) * R, this.y + Math.sin(b) * R); g.lineTo(this.x + Math.cos(b) * (R + 8), this.y + Math.sin(b) * (R + 8)); g.stroke(); }
    }
    if (this.d.boss || this.d.mini) return;
    if (this.showBar > 0 || p.lock === this) {
      const w = Math.max(30, this.r * 2.6), x = this.x - w / 2, y = this.y - this.r - 12;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x - 1, y - 1, w + 2, 7);
      g.fillStyle = '#d9483b'; g.fillRect(x, y, w * clamp(this.hp / this.maxHp, 0, 1), 3);
      g.fillStyle = this.state === 'broken' ? '#7ff7e4' : '#e8d48a'; g.fillRect(x, y + 4, w * clamp(this.stg / this.d.poise, 0, 1), 1.5);
      if (this.d.phase2 && !this.p2) { g.fillStyle = '#ff9a3c'; g.fillRect(x + w * this.d.phase2.at - .5, y - 2, 1.5, 7); }
    }
  }
  draw(g) {
    const a = this.dead ? Math.max(0, 1 - this.deadT / 1.2) : 1; if (a <= 0) return;
    g.save(); g.globalAlpha *= a; g.translate(this.x, this.y);
    g.fillStyle = 'rgba(0,0,0,.33)'; g.beginPath(); g.ellipse(0, this.r * .5, this.r * 1.15, this.r * .55, 0, 0, TAU); g.fill();
    if (this.p2) { const gr = g.createRadialGradient(0, 0, this.r * .5, 0, 0, this.r * 2); gr.addColorStop(0, `rgba(255,140,50,${.25 + .1 * Math.sin(G.time * 8)})`); gr.addColorStop(1, 'rgba(255,140,50,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, this.r * 2, 0, TAU); g.fill(); }
    if (this.hop) { g.translate(0, -this.hop * 40); g.scale(1 + this.hop * .25, 1 + this.hop * .25); }
    g.rotate(this.face);
    const s = this.steps && this.state === 'attack' ? this.steps[this.step] : null, w = s ? s.w * this.wmul() : 1;
    const wind = s && this.t < w ? this.t / w : 0, act = s && this.t >= w && this.t < w + s.a;
    if (this.state === 'stagger' || this.state === 'broken' || this.state === 'crashed') g.rotate(Math.sin(G.time * 30) * .08);
    this['draw_' + this.type](g, wind, act, s);
    g.restore();
    if (this.boundT > 0 && !this.dead) { // wrapped: coils of the whip around it
      g.save(); g.translate(this.x, this.y); g.strokeStyle = '#a8e07a'; g.lineWidth = 3;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(0, k * 5 - 7, this.r + 3, (this.r + 3) * .4, 0, 0, TAU); g.stroke(); }
      g.restore();
    }
  }
  // ── the Verdant's creatures (facing +x)
  vine(g, L, curl, col, w) { // a lashing vine from the origin out to L, curling back as it winds up
    g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 0);
    const n = 8; for (let i = 1; i <= n; i++) { const k = i / n, x = L * k * (1 - curl * .7), y = Math.sin(k * 5 + this.anim * 2) * 5 * (1 - curl) + curl * 26 * Math.sin(k * Math.PI); g.lineTo(x, y); }
    g.stroke(); g.lineCap = 'butt';
  }
  draw_lasher(g, wind, act, s) {
    g.fillStyle = this.fc('#3d5a2c'); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + .3; g.beginPath(); g.ellipse(Math.cos(a) * 12, Math.sin(a) * 12, 9, 4, a, 0, TAU); g.fill(); } // leaves at its base
    const L = act && s ? s.reach : 26 + Math.sin(this.anim) * 4;
    this.vine(g, L, wind, this.fc(s && s.pull ? '#c8e090' : '#7fb05a'), s && s.pull ? 4 : 5);
    if (act && s) { g.fillStyle = this.fc('#e8f4c0'); g.beginPath(); g.arc(L, 0, 4, 0, TAU); g.fill(); }
    g.fillStyle = this.fc('#5f8f4a'); g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill();
    g.fillStyle = this.fc('#8fd06a'); g.beginPath(); g.arc(-2, -2, 6, 0, TAU); g.fill();
    g.fillStyle = '#e0607a'; g.beginPath(); g.arc(4, 0, 3 + wind * 2, 0, TAU); g.fill(); // its mouth opens as it winds up
  }
  draw_thornback(g, wind, act, s) {
    const st = Math.sin(this.anim * 1.4) * 5, ch = s && s.id === 'charge';
    g.fillStyle = this.fc('#4a3424'); for (const [x, sd] of [[10, -1], [10, 1], [-10, -1], [-10, 1]]) g.fillRect(x + (sd * x > 0 ? st : -st) - 3, sd * 14 - 3, 7, 6);
    g.fillStyle = this.fc('#7a5236'); g.beginPath(); g.ellipse(-2, 0, 20, 14, 0, 0, TAU); g.fill();
    g.fillStyle = this.fc('#9a6a44'); g.beginPath(); g.ellipse(14 + (act ? 4 : -wind * 3), 0, 9, 8, 0, 0, TAU); g.fill(); // head, lowered for a charge
    g.strokeStyle = this.fc('#efe2c8'); g.lineWidth = 2.5; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(19, sd * 4); g.quadraticCurveTo(27, sd * 6, 26, sd * 12); g.stroke(); } // tusks
    g.strokeStyle = this.fc(ch && wind > 0 ? '#c84a3a' : '#3d5a2c'); g.lineWidth = 2; // brambles along its back, bristling before a charge
    for (let k = 0; k < 7; k++) { const x = -16 + k * 4.5, L = 5 + (k % 2) * 3 + (ch ? wind * 4 : 0); g.beginPath(); g.moveTo(x, -3); g.lineTo(x - 3, -3 - L); g.moveTo(x, 3); g.lineTo(x - 3, 3 + L); g.stroke(); }
    g.fillStyle = '#ffd27a'; g.fillRect(19, -4, 2, 2); g.fillRect(19, 2, 2, 2);
  }
  draw_warden(g, wind, act, s) {
    const slam = s && s.slam, sweep = s && s.id === 'sweep', lift = slam ? wind : 0, sw = sweep ? (act ? 1 : -wind * .6) : 0;
    g.fillStyle = this.fc('#3b2a1e'); for (const [x, y] of [[-14, -20], [-14, 20], [8, -22], [8, 22]]) { g.beginPath(); g.arc(x + Math.sin(this.anim + x) * 3, y, 7, 0, TAU); g.fill(); } // root-feet
    for (const sd of [-1, 1]) { // branch arms
      const ax = 26 + lift * 10 + (sd > 0 ? sw * 14 : 0), ay = sd * (30 - (sd > 0 ? sw * 26 : 0) - lift * 6);
      g.strokeStyle = this.fc('#5a3f2a'); g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(4, sd * 18); g.quadraticCurveTo(18, sd * 30, ax, ay); g.stroke(); g.lineCap = 'butt';
      g.fillStyle = this.fc('#2c5234'); g.beginPath(); g.arc(ax, ay, 9 + lift * 3, 0, TAU); g.fill();
    }
    g.fillStyle = this.fc('#5a3f2a'); g.beginPath(); g.arc(0, 0, 24, 0, TAU); g.fill(); // trunk
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 2; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(0, 0, 6 + k * 5, k, k + 2); g.stroke(); }
    g.fillStyle = this.fc(this.p2 ? '#3d5a2c' : '#2c5234'); for (const [x, y, r] of [[-10, -12, 14], [-12, 12, 13], [-20, 0, 12], [-2, 0, 10]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } // its crown, pulled back over its shoulders
    g.fillStyle = 'rgba(120,170,100,.35)'; g.beginPath(); g.arc(-12, -14, 7, 0, TAU); g.fill();
    g.fillStyle = this.p2 ? '#ff9a3c' : '#e8d060'; g.fillRect(14, -8, 4, 4); g.fillRect(14, 4, 4, 4);
  }
  draw_hale(g, wind, act, s) {
    // the camp's head of security, still in his armour, still upright; the forest is growing through him
    const p2 = this.p2, bob = Math.sin(this.anim) * 1.5;
    if (p2) g.rotate(Math.sin(G.time * 13) * Math.sin(G.time * 3.1) * .12); // the vines move him now, not quite right
    g.fillStyle = this.fc('#2e3238'); g.fillRect(-4 + bob, -8, 8, 4); g.fillRect(-4 - bob, 4, 8, 4);
    g.fillStyle = this.fc(p2 ? '#4a5048' : '#566070'); g.beginPath(); g.moveTo(9, 0); g.quadraticCurveTo(5, -15, -11, -12); g.lineTo(-15, -3); g.lineTo(-15, 3); g.lineTo(-11, 12); g.quadraticCurveTo(5, 15, 9, 0); g.fill();
    g.fillStyle = this.fc('#7a8692'); g.fillRect(-6, -14, 9, 5); g.fillRect(-6, 9, 9, 5); // shoulder plates
    if (p2) { g.strokeStyle = '#1c2024'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-8, -10); g.lineTo(-2, -4); g.lineTo(-6, 2); g.moveTo(0, 8); g.lineTo(-4, 12); g.stroke(); } // split armour
    g.strokeStyle = this.fc('#5f8f4a'); g.lineWidth = p2 ? 3 : 1.8; // vines threaded through the joints
    g.beginPath(); g.moveTo(-14, -2); g.quadraticCurveTo(-4, -16, 4, -9); g.moveTo(-12, 6); g.quadraticCurveTo(-2, 14, 6, 6); if (p2) { g.moveTo(2, -6); g.quadraticCurveTo(14, -16, 22, -10 + Math.sin(G.time * 6) * 4); g.moveTo(2, 6); g.quadraticCurveTo(14, 16, 22, 10 - Math.sin(G.time * 5) * 4); } g.stroke();
    g.fillStyle = '#f0ece0'; for (const [x, y] of [[-4, -13], [-1, 12], [-9, -8], p2 ? [3, 13] : [-9, 9]]) { g.beginPath(); g.arc(x, y, 1.8, 0, TAU); g.fill(); } // small white blooms
    g.fillStyle = this.fc('#3a3f45'); g.beginPath(); g.arc(1, 0, 6.5, 0, TAU); g.fill(); // helmet
    g.fillStyle = '#c8bca4'; g.beginPath(); g.arc(1, 2, 4, -.4, 1.9); g.fill(); // pale bark creeping over half his face
    g.fillStyle = p2 ? '#a8e07a' : '#8ff0ff'; g.fillRect(4, -3.5, 3, 4); // the visor light, still on
    if (!this.shieldBroken) { // riot shield
      const sx = 13 + (s && s.id === 'bash' ? (act ? 6 : -wind * 3) : 0);
      g.fillStyle = this.fc('#7a8692'); g.fillRect(sx, -15, 6, 30); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(sx + 4, -15, 2, 30); g.fillStyle = '#d8842f'; g.fillRect(sx, -2, 6, 4);
    } else { g.strokeStyle = this.fc('#5f8f4a'); g.lineWidth = 2.5; g.beginPath(); g.moveTo(8, 0); g.lineTo(20 + (act ? 10 : 0), Math.sin(G.time * 9) * 6); g.stroke(); }
    if (s && (s.id === 'baton' || this.atk && this.atk.id === 'baton')) { g.save(); g.translate(6, -10); g.rotate(-.6 * wind + (act ? .8 : 0)); g.fillStyle = this.fc('#1c2024'); g.fillRect(0, -2, 22, 4); g.restore(); }
  }
  draw_matriarch(g, wind, act, s) {
    g.fillStyle = this.fc('#2c4426'); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU + .2; g.beginPath(); g.ellipse(Math.cos(a) * 30, Math.sin(a) * 30, 22, 9, a, 0, TAU); g.fill(); } // great leaves
    const lash = s && s.reach, L = act && lash ? s.reach : 40;
    for (let k = 0; k < 5; k++) { g.save(); g.rotate((k - 2) * .45 + (lash && act ? 0 : Math.sin(this.anim * .7 + k) * .2)); this.vine(g, k === 2 ? L : 34 + k * 3, wind, this.fc('#7fb05a'), k === 2 ? 7 : 4); g.restore(); }
    g.fillStyle = this.fc('#4d7a3a'); g.beginPath(); g.arc(0, 0, 26, 0, TAU); g.fill();
    g.fillStyle = this.fc('#6a9a4a'); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; g.beginPath(); g.ellipse(Math.cos(a) * 14, Math.sin(a) * 14, 10, 6, a, 0, TAU); g.fill(); }
    g.fillStyle = '#5a1a2a'; g.beginPath(); g.arc(4, 0, 10 + wind * 5, 0, TAU); g.fill(); // the maw
    g.fillStyle = '#f0e0d0'; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; g.beginPath(); g.moveTo(4 + Math.cos(a) * (10 + wind * 5), Math.sin(a) * (10 + wind * 5)); g.lineTo(4 + Math.cos(a + .2) * 5, Math.sin(a + .2) * 5); g.lineTo(4 + Math.cos(a - .2) * 5, Math.sin(a - .2) * 5); g.fill(); }
  }
  draw_mother(g, wind, act) {
    g.save(); g.scale(2.1, 2.1); this.draw_swarmer(g, wind, act); g.restore();
    g.fillStyle = this.fc('#8a6a2a'); g.beginPath(); g.ellipse(-26, 0, 18 + wind * 4, 15 + wind * 4, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(212,224,74,.7)'; for (const [x, y] of [[-30, -6], [-22, 6], [-34, 5]]) { g.beginPath(); g.arc(x, y, 3 + wind * 2, 0, TAU); g.fill(); }
  }
  draw_captain(g, wind, act, s) {
    g.save(); g.scale(1.25, 1.25); this.draw_bulwark(g, wind, act, s); g.restore();
    g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(-4, -8); g.lineTo(6, 0); g.lineTo(-4, 8); g.fill();
  }
  draw_alpha(g, wind, act, s) {
    g.save(); g.scale(1.22, 1.22); this.draw_crusher(g, wind, act, s); g.restore();
    g.fillStyle = this.fc('#e8dcc8'); for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(18, sd * 10); g.lineTo(34, sd * 20); g.lineTo(20, sd * 16); g.fill(); }
  }
  draw_swarmer(g, wind, act) {
    const c = this.fc('#b88a3e');
    g.strokeStyle = this.fc('#5a3f1c'); g.lineWidth = 1.6;
    for (const i of [-1, 0, 1]) for (const s of [-1, 1]) { const ph = this.anim * 2 + i * 2 + (s > 0 ? Math.PI : 0); g.beginPath(); g.moveTo(i * 4, s * 4); g.lineTo(i * 5 + Math.sin(ph) * 3, s * 13); g.stroke(); }
    g.fillStyle = this.fc('#7a5a26'); g.beginPath(); g.ellipse(-8, 0, 7, 6, 0, 0, TAU); g.fill();
    g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, 9, 7, 0, 0, TAU); g.fill();
    g.fillStyle = this.fc('#d9b060'); g.beginPath(); g.ellipse(8, 0, 5, 5, 0, 0, TAU); g.fill();
    const o = wind * 3 + (act ? 4 : 0); g.strokeStyle = this.fc('#3a2610'); g.lineWidth = 2;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(11, s * 3); g.lineTo(17, s * (1.5 + o)); g.stroke(); }
    g.fillStyle = '#ff5b3d'; g.fillRect(9, -3, 2, 2); g.fillRect(9, 1, 2, 2);
  }
  draw_stalker(g, wind, act, s) {
    g.fillStyle = this.fc('#2e2538'); const st = Math.sin(this.anim) * 4; g.fillRect(-4 + st, -9, 7, 4); g.fillRect(-4 - st, 5, 7, 4);
    const back = wind * 12, fwd = act ? 10 : 0, cross = this.step % 2 ? -1 : 1;
    g.strokeStyle = this.fc('#e6defa'); g.lineWidth = 2.5;
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(2, sd * 9); g.lineTo(26 - back + fwd, sd * (16 + back * .5) - (act ? sd * cross * 10 : 0)); g.stroke(); }
    g.fillStyle = this.fc('#4d3f5e'); g.beginPath(); g.ellipse(0, 0, 10, 12, 0, 0, TAU); g.fill();
    g.fillStyle = this.fc('#6b5a80'); g.beginPath(); g.ellipse(6, 0, 6, 5, 0, 0, TAU); g.fill();
    g.fillStyle = '#ff7ad9'; g.beginPath(); g.arc(9, 0, 2, 0, TAU); g.fill();
  }
  draw_spitter(g, wind) {
    const sw = 1 + wind * .3;
    g.strokeStyle = this.fc('#3f5220'); g.lineWidth = 2;
    for (let k = 0; k < 5; k++) { const a = k / 5 * TAU + Math.sin(this.anim + k) * .2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 17, Math.sin(a) * 17); g.stroke(); }
    g.fillStyle = this.fc('#6d8a3a'); g.beginPath(); g.arc(-2, 0, 13 * sw, 0, TAU); g.fill();
    g.fillStyle = this.fc('#93b452'); for (const [x, y] of [[-6, -5], [-3, 6], [-9, 2]]) { g.beginPath(); g.arc(x, y, 2.5 * sw, 0, TAU); g.fill(); }
    g.fillStyle = `rgba(201,240,96,${.6 + wind * .4})`; g.beginPath(); g.arc(10 * sw, 0, 4 + wind * 2, 0, TAU); g.fill();
  }
  draw_bulwark(g, wind, act, s) {
    const st = Math.sin(this.anim) * 4;
    g.fillStyle = this.fc('#33373c'); g.fillRect(-6 + st, -14, 10, 6); g.fillRect(-6 - st, 8, 10, 6);
    g.fillStyle = this.fc('#5f666d'); g.fillRect(-14, -13, 26, 26);
    g.fillStyle = this.fc('#d8842f'); g.fillRect(-14, -3, 26, 5);
    g.fillStyle = this.fc('#3a3f45'); g.fillRect(-4, -6, 10, 12); g.fillStyle = '#ff5b3d'; g.fillRect(4, -3, 2, 6);
    const isStrike = s && s.dmg === 22, raise = isStrike ? wind : 0;
    g.save(); g.translate(0, -16); g.rotate(-1.4 * raise + (act && isStrike ? .9 : 0));
    g.fillStyle = this.fc('#4b5157'); g.fillRect(0, -3, 26, 6); g.fillStyle = this.fc('#8a929a'); g.fillRect(22, -6, 9, 12); g.restore();
    if (this.shieldBroken) { g.fillStyle = this.fc('#8a929a'); g.fillRect(16, -10, 6, 12); g.fillStyle = '#d8842f'; g.fillRect(17, -8, 4, 3); return; }
    const sx = 16 + (s && !isStrike ? wind * -4 + (act ? 6 : 0) : 0);
    g.fillStyle = this.fc('#8a929a'); g.fillRect(sx, -22, 8, 44);
    g.fillStyle = this.fc('#d8842f'); for (let k = -20; k < 20; k += 10) g.fillRect(sx + 1, k, 6, 4);
    g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(sx + 6, -22, 2, 44);
  }
  draw_crusher(g, wind, act, s) {
    const slam = s && s.slam, lift = slam ? wind : 0, sweep = s && !s.slam ? (act ? 1 : wind * -.5) : 0;
    g.fillStyle = this.fc('#5a3a2e');
    for (const sd of [-1, 1]) {
      const fx = 20 + lift * 6 + (sd > 0 ? sweep * 14 : 0), fy = sd * (26 - (sd > 0 ? sweep * 20 : 0)), fr = 11 * (1 + lift * .35);
      g.beginPath(); g.arc(fx, fy, fr, 0, TAU); g.fill();
    }
    g.fillStyle = this.fc('#6e4637'); g.beginPath(); g.ellipse(0, 0, 26, 28, 0, 0, TAU); g.fill();
    g.fillStyle = this.fc('#8a5b47'); for (const [x, y, r] of [[-8, -12, 9], [-10, 10, 8], [4, 0, 10]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    g.fillStyle = this.fc('#4a2e24'); g.beginPath(); g.arc(16, 0, 9, 0, TAU); g.fill();
    g.fillStyle = '#ffb347'; g.fillRect(20, -4, 3, 3); g.fillRect(20, 1, 3, 3);
  }
}

// ── The Excavator: Region 1's first major boss
class Excavator extends Enemy {
  constructor(x, y) {
    super('excavator', x, y);
    this.face = Math.PI; this.dormant = true; this.phase = 1; this.idle = 1; this.spinAng = 0; this.drill = 0; this.tick = 0; this.boomed = false;
    this.legT = 0;
  }
  wmul() { return this.phase >= 2 ? .85 : 1; }
  armor() { return this.phase === 1 ? this.d.armor : 0; }
  wake() { this.dormant = false; this.state = 'intro'; this.t = 0; Sfx.play('roar'); G.shake(12); }
  update(dt) {
    if (this.dead) {
      this.deadT += dt;
      if (this.deadT < 2.4 && Math.random() < dt * 14) { const a = rand(0, TAU), r = rand(0, 40); G.burst(this.x + Math.cos(a) * r, this.y + Math.sin(a) * r, 10, pick(['#ff9a3c', '#ffd27a', '#7ff7e4']), 260, 3, .6); G.shake(5); Sfx.play('hit'); }
      if (this.deadT >= 2.4 && !this.boomed) { this.boomed = true; G.burst(this.x, this.y, 60, '#ffb347', 420, 4, 1.2); G.ring(this.x, this.y, 220, '#ffd27a'); G.shake(16); Sfx.play('slam'); G.onBossDead(); }
      return;
    }
    if (this.dormant) return;
    if (this.flash > 0) this.flash -= dt;
    if (this.markT > 0) this.markT -= dt;
    if (this.phase === 3 && this.state !== 'transition') { this.rockT -= dt; if (this.rockT <= 0) { this.rockT = 3.2; G.rockfall(G.player, { n: 3, r: 56, delay: 1.2, spread: 150 }, 12, this); } }
    for (const k in this.cds) this.cds[k] -= dt;
    this.stgT -= dt; if (this.stgT <= 0 && this.state !== 'broken') this.stg = Math.max(0, this.stg - this.d.poise * .12 * dt);
    this.t += dt; this.drill += dt * (this.state === 'attack' && this.atk && (this.atk.id === 'sweep' || this.atk.id === 'spin') ? 30 : 6);
    let tv = null;
    switch (this.state) {
      case 'intro': if (this.t >= 1.6) { this.state = 'chase'; this.t = 0; this.idle = .6; } break;
      case 'chase': tv = this.bossThink(dt); break;
      case 'attack': this.updAttack(dt); break;
      case 'crashed': if (this.t >= 2.4) { this.state = 'chase'; this.t = 0; this.idle = .3; } break;
      case 'stagger': if (this.t >= this.stagDur) { this.state = 'chase'; this.t = 0; this.idle = .3; } break;
      case 'broken': if (this.t >= 3) { this.state = 'chase'; this.t = 0; this.stg = 0; this.idle = .2; } break;
      case 'transition': if (this.t >= 1.8) { this.state = 'chase'; this.t = 0; this.idle = .4; } break;
    }
    if (tv) { const k = 1 - Math.exp(-6 * dt); this.vx = lerp(this.vx, tv.x, k); this.vy = lerp(this.vy, tv.y, k); }
    else if (this.state !== 'attack') { this.vx *= Math.exp(-8 * dt); this.vy *= Math.exp(-8 * dt); }
    this.bumped = World.move(this, this.vx * dt, this.vy * dt);
    this.anim += dt * (1 + Math.hypot(this.vx, this.vy) / 30);
    if (this.state === 'attack' && this.atk && this.atk.special === 'charge' && this.t >= this.steps[0].w * this.wmul() && this.t < this.steps[0].w * this.wmul() + this.steps[0].a && this.bumped) this.crash();
  }
  bossThink(dt) {
    const p = G.player, q = this.tgt(), d = dist(this, q), a = angTo(this, q), fa = Math.abs(angDiff(this.face, a)), ph2 = this.phase >= 2;
    this.face = turnTo(this.face, a, dt * this.d.turn * (ph2 ? 1.25 : 1));
    const sp = this.d.speed * (ph2 ? 1.25 : 1);
    if (this.idle > 0 || p.state === 'dead') { this.idle -= dt; return d > 180 ? { x: Math.cos(a) * sp * .6, y: Math.sin(a) * sp * .6 } : null; }
    const opts = [], add = (k, w) => { if ((this.cds[k] || 0) <= 0) opts.push([k, w]); };
    if (d < 200 && fa < .7) { add('stomp', 3); add('sweep', 2); }
    if (d < 210 && fa > 1.4) add('slam', 5); else if (d < 190) add('slam', 1.5);
    if (d > 230 && d < 700 && fa < .35) add('charge', 4);
    if (ph2 && d > 160) add('discharge', 1.6); else if (d > 260) add('discharge', .8);
    if (ph2 && d < 380 && fa < 1) add('spin', 2.2);
    if (opts.length) {
      let tot = 0; for (const o of opts) tot += o[1];
      let r = Math.random() * tot; for (const [k, w] of opts) { r -= w; if (r <= 0) { this.startAttack(EXC[k]); return null; } }
    }
    return d > 170 ? { x: Math.cos(a) * sp, y: Math.sin(a) * sp } : null;
  }
  startAttack(k) { super.startAttack(k); this.tick = 0; this.closePass = false; }
  endAttack() {
    const was = this.atk && this.atk.id; super.endAttack(); this.idle = rand(.55, 1.1) * (this.phase >= 2 ? .75 : 1);
    if (this.phase === 3 && was === 'charge' && Math.random() < .65) { this.cds.discharge = 0; this.startAttack(EXC.discharge); } // phase 3 chains a charge into a discharge
  }
  updAttack(dt) {
    const s = this.steps[this.step];
    if (!s.special) return super.updAttack(dt);
    const w = s.w * this.wmul(), T = this.t, p = G.player;
    if (s.special === 'charge') {
      if (T < w) { if (T < w - .3) this.face = turnTo(this.face, angTo(this, this.tgt()), dt * 3); this.vx = -Math.cos(this.face) * 50; this.vy = -Math.sin(this.face) * 50; }
      else if (T < w + s.a) {
        if (!this.fired) { this.fired = true; Sfx.play('charge'); }
        const sp = 640 * PACE.lunge * (this.phase >= 2 ? 1.1 : 1); this.vx = Math.cos(this.face) * sp; this.vy = Math.sin(this.face) * sp;
        if (!this.hitDone && dist(this, p) <= this.r + p.r + 4) { this.hitDone = true; G.hitPlayer(this, { dmg: s.dmg, red: true, kb: 420, owner: this }); }
        else if (!this.hitDone && !this.closePass && dist(this, p) <= this.r + p.r + 70) { this.closePass = true; G.nearMiss(); }
        if (Math.random() < .6) G.burst(this.x - Math.cos(this.face) * 40, this.y - Math.sin(this.face) * 40, 2, '#a07850', 80, 3, .5);
      } else if (T < w + s.a + s.r) { this.vx *= .85; this.vy *= .85; }
      else this.endAttack();
    } else if (s.special === 'discharge') {
      this.vx *= .8; this.vy *= .8;
      if (T >= w && !this.fired) {
        this.fired = true; Sfx.play('discharge'); G.shake(9);
        G.waves.push({ x: this.x, y: this.y, r: this.r, max: 440, speed: 500, thick: 22, dmg: s.dmg, hit: false, col: '#7ff7e4', gaps: this.gaps });
        const n = this.phase >= 2 ? 14 : 10, off = rand(0, TAU);
        for (let i = 0; i < n; i++) { const a = off + i / n * TAU; if (G.inGap(a, this.gaps, .1)) continue; G.projs.push({ x: this.x + Math.cos(a) * 40, y: this.y + Math.sin(a) * 40, vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, r: 9, life: 2.4, owner: 'e', src: this, dmg: 11, red: true, col: '#7ff7e4' }); }
      }
      if (T >= w + s.a + s.r) this.endAttack();
    } else if (s.special === 'spin') {
      if (T < w) { this.vx *= .8; this.vy *= .8; }
      else if (T < w + s.a) {
        this.spinAng += dt * 14; const a = angTo(this, p), sp = 150 * PACE.move;
        this.vx = lerp(this.vx, Math.cos(a) * sp, .05); this.vy = lerp(this.vy, Math.sin(a) * sp, .05);
        this.tick -= dt;
        if (this.tick <= 0 && dist(this, p) <= this.r + 62 + p.r) { G.hitPlayer(this, { dmg: s.dmg, red: true, kb: 300, owner: this }); this.tick = .55; }
        if (Math.random() < .5) G.burst(this.x + rand(-60, 60), this.y + rand(-60, 60), 1, '#ffd27a', 200, 2, .3);
      } else if (T < w + s.a + s.r) { this.vx *= .85; this.vy *= .85; this.spinAng *= .9; }
      else { this.spinAng = 0; this.endAttack(); }
    }
  }
  crash() {
    this.cds.charge = EXC.charge.cd; this.atk = null; this.state = 'crashed'; this.t = 0; this.vx = this.vy = 0;
    G.shake(14); Sfx.play('slam');
    G.burst(this.x + Math.cos(this.face) * 50, this.y + Math.sin(this.face) * 50, 30, '#8a6a50', 300, 4, .8);
    G.toastOnce('core', 'It crashed — the core is venting. Strike it now!');
  }
  immune() { return this.state === 'intro' || this.state === 'transition'; }
  hitMods(h, behind) {
    let dm = 1, sm = 1, tag = null;
    if (this.state === 'crashed') { dm = 2; sm = 2; tag = 'core'; }
    else if (this.phase >= 2 && behind) { dm = 1.5; sm = 1.3; tag = 'core'; }
    return { dm, sm, tag };
  }
  afterHit() {
    if (this.phaseCheck()) return;
    if (this.state !== 'broken' && this.stg >= this.d.poise) this.breakPoise();
  }
  phaseCheck() {
    if (this.phase === 2 && this.hp <= this.maxHp * .25) {
      this.phase = 3; this.state = 'transition'; this.t = 0; this.atk = null; this.stg = 0; this.rockT = 2;
      G.burst(this.x, this.y, 50, '#ff6b3a', 420, 4, 1.1); G.shake(16); Sfx.play('roar');
      G.waves.push({ x: this.x, y: this.y, r: this.r, max: 260, speed: 600, thick: 30, dmg: 0, hit: false, col: '#ff6b3a' });
      G.banner = { t: 0, title: 'The Bore collapses', sub: 'Watch the ceiling — and its charges' }; Story.onBoss(3);
      return true;
    }
    if (this.phase === 1 && this.hp <= this.maxHp * .5) {
      this.phase = 2; this.state = 'transition'; this.t = 0; this.atk = null; this.stg = 0;
      G.burst(this.x, this.y, 40, '#9a5530', 380, 4, 1); G.shake(14); Sfx.play('roar');
      G.waves.push({ x: this.x, y: this.y, r: this.r, max: 260, speed: 600, thick: 30, dmg: 0, hit: false, col: '#ffd27a' });
      G.banner = { t: 0, title: 'Its armour shatters', sub: 'The core is exposed — strike from behind' }; Story.onBoss(2);
      return true;
    }
    return false;
  }
  die() {
    if (this.dead) return;
    this.dead = true; this.deadT = 0; this.state = 'dead'; G.stats.kills++;
    if (G.player.lock === this) G.player.lock = null;
    Sfx.play('roar');
  }

  drawTeleTop(g) {
    if (this.dormant) return;
    const s = this.state === 'attack' && this.steps ? this.steps[this.step] : null;
    if (!s || !s.special) return super.drawTeleTop(g);
    const w = s.w * this.wmul(), k = clamp(this.t / w, 0, 1), locked = this.t > w - .3;
    g.strokeStyle = locked ? '#ff5a4a' : `rgba(255,90,74,${.45 + .45 * k})`; g.lineWidth = locked ? 3.5 : 2; if (!locked) g.setLineDash([9, 7]);
    if (s.special === 'charge' && this.t < w + s.a) { g.save(); g.translate(this.x, this.y); g.rotate(this.face); g.strokeRect(0, -this.r - 6, 760, (this.r + 6) * 2); g.restore(); }
    else if (s.special === 'spin' && this.t < w + s.a) { g.beginPath(); g.arc(this.x, this.y, this.r + 62, 0, TAU); g.stroke(); }
    else if (s.special === 'discharge' && this.t < w) G.drawGapMarks(g, this.x, this.y, 70 + 380 * k, this.gaps, k);
    g.setLineDash([]);
  }
  drawTele(g) {
    if (this.dead || this.dormant || this.state !== 'attack' || !this.steps) return;
    const s = this.steps[this.step], w = s.w * this.wmul(), k = clamp(this.t / w, 0, 1);
    if (!s.special) return super.drawTele(g);
    if (s.special === 'charge' && this.t < w + s.a) {
      const L = 760, h = this.r + 6; g.save(); g.translate(this.x, this.y); g.rotate(this.face);
      g.fillStyle = `rgba(255,74,61,${this.t < w ? .05 + .15 * k : .12})`; g.fillRect(0, -h, L, h * 2);
      g.strokeStyle = `rgba(255,74,61,${.3 + .4 * k})`; g.lineWidth = 2; g.strokeRect(0, -h, L, h * 2);
      for (let x = 60; x < L; x += 70) { g.beginPath(); g.moveTo(x, -14); g.lineTo(x + 18, 0); g.lineTo(x, 14); g.stroke(); }
      g.restore();
    } else if (s.special === 'discharge' && this.t < w) {
      g.strokeStyle = `rgba(255,74,61,${.2 + .5 * k})`; g.lineWidth = 2; g.setLineDash([10, 10]);
      g.beginPath(); g.arc(this.x, this.y, 60 + 380 * k, 0, TAU); g.stroke(); g.setLineDash([]);
      G.drawGapMarks(g, this.x, this.y, 70 + 380 * k, this.gaps, k);
    } else if (s.special === 'spin' && this.t < w + s.a) {
      g.fillStyle = `rgba(255,74,61,${this.t < w ? .06 + .14 * k : .16})`; g.beginPath(); g.arc(this.x, this.y, this.r + 62, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,74,61,.6)'; g.lineWidth = 2; g.stroke();
    }
  }
  draw(g) {
    if (this.dead && this.deadT > 2.4) { g.fillStyle = 'rgba(40,24,18,.8)'; g.beginPath(); g.ellipse(this.x, this.y, 60, 44, this.face, 0, TAU); g.fill(); return; }
    const s = this.state === 'attack' && this.steps ? this.steps[this.step] : null, w = s ? s.w * this.wmul() : 1;
    const wind = s && this.t < w ? this.t / w : 0, act = s && this.t >= w && this.t < w + s.a, id = this.atk ? this.atk.id : '';
    const ph2 = this.phase >= 2, coreOpen = ph2 || this.state === 'crashed' || this.state === 'broken';
    if (this.phase === 3 && !this.dead) { const gr = g.createRadialGradient(this.x, this.y, 20, this.x, this.y, 120); gr.addColorStop(0, `rgba(255,80,40,${.25 + .12 * Math.sin(G.time * 10)})`); gr.addColorStop(1, 'rgba(255,80,40,0)'); g.fillStyle = gr; g.beginPath(); g.arc(this.x, this.y, 120, 0, TAU); g.fill(); }
    g.save(); g.translate(this.x, this.y);
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(0, 18, 70, 46, 0, 0, TAU); g.fill();
    if (this.dormant) g.globalAlpha = .85;
    g.rotate(this.face + this.spinAng);
    if (this.state === 'crashed' || this.state === 'broken' || this.state === 'stagger') g.rotate(Math.sin(G.time * 25) * .03);
    // glow for slam windup
    if (id === 'slam' && s && this.t < w + s.a) { const gr = g.createRadialGradient(0, 0, 20, 0, 0, 110); gr.addColorStop(0, `rgba(255,150,60,${.5 * wind})`); gr.addColorStop(1, 'rgba(255,150,60,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 110, 0, TAU); g.fill(); }
    // legs
    const raise = id === 'stomp' ? (act ? .3 : wind) : 0;
    g.strokeStyle = this.fc('#3b2a22'); g.lineCap = 'round';
    for (const [lx, i] of [[22, 0], [0, 1], [-22, 2]]) for (const sd of [-1, 1]) {
      const ph = this.anim * 1.6 + i * 2.1 + (sd > 0 ? Math.PI : 0), front = i === 0;
      let fx = lx + 10 + Math.sin(ph) * 6, fy = sd * 64;
      if (front && raise) { fx = lx + 30 + raise * 36; fy = sd * (54 - raise * 14); }
      const kx = (lx + fx) / 2 + (front && raise ? 10 : 0), ky = sd * 52;
      g.lineWidth = front && raise ? 10 + raise * 4 : 9;
      g.beginPath(); g.moveTo(lx, sd * 26); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
      g.fillStyle = this.fc('#9a5530'); g.beginPath(); g.arc(kx, ky, 6, 0, TAU); g.fill();
    }
    // drills
    for (const sd of [-1, 1]) {
      const sw = id === 'sweep' ? (act ? lerp(-1, 1, (this.t - w) / s.a) * sd * -1.2 : wind * sd * .6) : 0;
      g.save(); g.translate(36, sd * 22); g.rotate(sw + sd * .08);
      g.fillStyle = this.fc('#6c6f74'); g.beginPath(); g.moveTo(0, -12); g.lineTo(64, -1); g.lineTo(64, 1); g.lineTo(0, 12); g.fill();
      g.strokeStyle = 'rgba(30,30,34,.7)'; g.lineWidth = 2;
      for (let k = 0; k < 5; k++) { const x = ((k * 13 + this.drill * 8) % 64); const hh = 12 * (1 - x / 64); g.beginPath(); g.moveTo(x, -hh); g.lineTo(x + 6, hh); g.stroke(); }
      g.restore();
    }
    // body
    g.fillStyle = this.fc('#7a4428'); g.beginPath(); g.roundRect(-52, -36, 94, 72, 18); g.fill();
    g.fillStyle = this.fc(ph2 ? '#5a3324' : '#9a5530'); g.beginPath(); g.roundRect(-44, -30, 80, 60, 14); g.fill();
    if (!ph2) { g.fillStyle = this.fc('#b8693a'); for (const y of [-22, 6]) g.fillRect(-36, y, 56, 14); g.fillStyle = 'rgba(0,0,0,.25)'; for (const y of [-22, 6]) g.fillRect(-36, y + 12, 56, 2); }
    else { g.strokeStyle = '#ffb347'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-30, -20); g.lineTo(-12, -8); g.lineTo(-20, 6); g.moveTo(10, 14); g.lineTo(0, 22); g.stroke(); }
    // hazard brow and eyes
    g.fillStyle = '#e0b040'; g.fillRect(30, -24, 8, 48); g.fillStyle = '#2a1d17'; for (let y = -24; y < 24; y += 12) g.fillRect(30, y, 8, 6);
    const eye = this.dormant ? .35 : 1;
    g.fillStyle = `rgba(255,80,50,${eye})`; g.fillRect(38, -12, 5, 6); g.fillRect(38, 6, 5, 6);
    // core
    const pulse = .6 + .4 * Math.sin(G.time * 8), dis = id === 'discharge' && s && this.t < w ? wind : 0;
    if (coreOpen || dis > 0) {
      const R = 16 + dis * 8, gr = g.createRadialGradient(-44, 0, 2, -44, 0, R * 3);
      gr.addColorStop(0, `rgba(160,255,240,${.8 * pulse + dis * .2})`); gr.addColorStop(1, 'rgba(95,242,214,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(-44, 0, R * 3, 0, TAU); g.fill();
      g.fillStyle = '#c8fff4'; g.beginPath(); g.arc(-44, 0, R * .7, 0, TAU); g.fill();
    }
    if (!coreOpen) { g.fillStyle = this.fc('#6a3a22'); g.fillRect(-56, -16, 14, 32); g.fillStyle = 'rgba(95,242,214,.6)'; g.fillRect(-56, -2, 14, 4); }
    g.restore();
    if (this.state === 'crashed') { g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#7ff7e4'; g.fillText('Core exposed', this.x, this.y - 70); }
    if (this.state === 'attack' && id === 'spin' && this.t > w + s.a) for (let k = 0; k < 3; k++) { const a = G.time * 5 + k * 2.1; g.fillStyle = '#ffd27a'; g.fillRect(this.x + Math.cos(a) * 40 - 2, this.y - 60 + Math.sin(a) * 6, 4, 4); }
  }
}
const pick = a => a[Math.floor(Math.random() * a.length)];
// Trace a red zone. g: 2D context; z: from zoneOf(); k: 0..1 scales it from its origin (the wind-up's progress fill)
function zonePath(g, z, k = 1) {
  g.beginPath();
  if (z.kind === 'circle') { g.arc(z.cx, z.cy, Math.max(.1, z.R * k), 0, TAU); return; }
  const R = Math.max(.1, z.R * k), T = z.T * k, f = z.face, h = z.h, fx = Math.cos(f), fy = Math.sin(f);
  g.moveTo(z.cx, z.cy);
  if (T < 1) { g.arc(z.cx, z.cy, R, f - h, f + h); g.closePath(); return; }
  const ex = z.cx + fx * T, ey = z.cy + fy * T;
  g.lineTo(z.cx + Math.cos(f - h) * R, z.cy + Math.sin(f - h) * R);
  g.arc(ex, ey, R, f - h, f + h);
  g.lineTo(z.cx + Math.cos(f + h) * R, z.cy + Math.sin(f + h) * R);
  g.closePath();
}
