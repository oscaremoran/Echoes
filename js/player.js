'use strict';
// ── The player: movement, stamina, dodge, weapon chains, firearm, healing
class Player {
  static BLADE = { monoblade: 56, daggers: 28, hammer: 54, whip: 34 }; // drawn weapon length, so a thrust's reach and its picture agree
  constructor(x, y) {
    this.x = x; this.y = y; this.r = 12; this.vx = 0; this.vy = 0; this.face = -Math.PI / 2; this.aim = this.face;
    this.state = 'free'; this.t = 0; this.hp = this.maxHp; this.st = this.maxSt; this.res = 0;
    this.stDelay = 0; this.exhaust = 0; this.iframe = false; this.iframeT = 0; this.hyper = false;
    this.combo = 0; this.comboT = 0; this.comboIdx = 0; this.atk = null; this.hitSet = null; this.charge = 0; this.chargeHold = false;
    this.fireCd = 0; this.slowT = 0; this.flash = 0; this.held = false;
    this.lock = null; this.dodgeDir = 0; this.walk = 0; this.activeFired = false; this.mv = { x: 0, y: 0, l: 0 }; this.closeCall = 0; this.isCounter = false; this.frenzyT = 0; this.shotHold = null;
  }
  get maxHp() { return PLAYER.hp + G.save.lv.vit * PLAYER.hpPerVit + (G.save.vigor || 0) * PLAYER.vigorHp; }
  abCost() { return this.weapon.ability.cost; }
  get maxSt() { return PLAYER.st + G.save.lv.end * PLAYER.stPerEnd; }
  get strMul() { return 1 + G.save.lv.str * PLAYER.dmgPerStr; }
  get wkey() { return G.save.slots[G.save.active]; }
  get weapon() { return WEAPONS[this.wkey]; }
  canSpend() { return this.exhaust <= 0 && this.st > 0; }
  useSt(n) {
    if (n <= 0) return;
    this.st -= n; this.stDelay = PLAYER.stDelay;
    if (this.st <= 0) { this.st = 0; this.exhaust = PLAYER.exhaust; G.toastOnce('exhaust', 'Stamina depleted — you can’t act for a moment. Pace yourself.'); }
  }

  update(dt) {
    const I = Input;
    this.t += dt * (this.state === 'attack' && this.frenzyT > 0 ? 1.3 : 1); // Frenzy: faster swings
    for (const k of ['flash', 'fireCd', 'slowT', 'exhaust', 'iframeT', 'closeCall', 'frenzyT']) if (this[k] > 0) this[k] -= dt;
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    if (this.lock && (this.lock.dead || this.lock.dormant || dist(this, this.lock) > 560)) this.lock = null;
    if (this.state === 'dead') { this.vx *= .9; this.vy *= .9; return; }
    if (I.take('lock')) G.toggleLock();

    let mx = (I.down.right ? 1 : 0) - (I.down.left ? 1 : 0), my = (I.down.down ? 1 : 0) - (I.down.up ? 1 : 0);
    const ml = Math.hypot(mx, my); if (ml) { mx /= ml; my /= ml; }
    this.mv = { x: mx, y: my, l: ml };
    if (this.lock) this.aim = angTo(this, this.lock);
    else if (I.mouse.last > 0) this.aim = Math.atan2(G.mouseW.y - this.y, G.mouseW.x - this.x); // once the mouse is used, it always aims
    else if (ml) this.aim = Math.atan2(my, mx);

    this.iframe = this.iframeT > 0; this.hyper = false;
    let tv = null;
    switch (this.state) {
      case 'free': {
        if (this.held) { tv = { x: 0, y: 0 }; Input.clear(); break; } // held fast by the Matriarch's vines (a scripted moment)
        if (this.actions()) break;
        let sp = PLAYER.speed; // no sprint: base movement is fast
        if (this.slowT > 0) sp *= .6;
        if (World.mudAt(this.x, this.y)) sp *= .85;
        tv = { x: mx * sp, y: my * sp };
        this.face = turnTo(this.face, this.aim, dt * 20);
        break;
      }
      case 'drec': // dodge recovery
        tv = { x: mx * 140, y: my * 140 };
        if (this.t >= PLAYER.dodgeRecovery) { this.state = 'free'; this.t = 0; } else if (this.t > .03) this.actions('drec');
        break;
      case 'dodge': {
        const D = PLAYER.dodgeTime, k = Math.min(1, this.t / D), sp = lerp(820, 220, Math.sqrt(k)) * (World.mudAt(this.x, this.y) ? .6 : 1); // mud: shorter dodges
        this.vx = Math.cos(this.dodgeDir) * sp; this.vy = Math.sin(this.dodgeDir) * sp;
        if (Math.random() < .5) G.ghost(this);
        // click during the second half of a dodge: dodge-strike (a counter if something just missed you)
        if (this.t > D * .45 && Input.peek('light') && this.canSpend()) { Input.take('light'); this.startAttack('dstrike', this.weapon.dstrike); break; }
        if (this.t >= D) { this.state = 'drec'; this.t = 0; }
        break;
      }
      case 'attack': this.updAttack(dt); break;
      case 'hurt': // brief flinch: you can dodge out at once; steer after .08s, attack after .1s
        if (Input.peek('dodge') && this.canSpend()) { Input.take('dodge'); this.startDodge(); break; }
        if (this.t > .08) tv = { x: mx * 240, y: my * 240 };
        if (this.t > .1 && this.actions('hurt')) break;
        if (this.t >= PLAYER.hurtStun) { this.state = 'free'; this.t = 0; }
        break;
      case 'heal':
        tv = { x: mx * PLAYER.healSpeed, y: my * PLAYER.healSpeed };
        if (this.t >= PLAYER.healTime) {
          this.hp = Math.min(this.maxHp, this.hp + PLAYER.healAmount); G.save.inj--; Sfx.play('heal');
          G.burst(this.x, this.y, 16, '#5ff2d6', 90, 2, .7); G.num(this.x, this.y - 24, '+' + PLAYER.healAmount, '#7ff7e4');
          this.state = 'free'; this.t = 0;
        }
        break;
      case 'swap':
        tv = { x: mx * 110, y: my * 110 };
        if (this.t >= .2 && !this.swapped) { this.swapped = true; G.save.active = 1 - G.save.active; this.combo = 0; G.toast(this.weapon.name, 1.2); }
        if (this.t >= .42) { this.state = 'free'; this.t = 0; }
        break;
      case 'finisher': this.updFinisher(dt); break;
    }
    if (this.state === 'free' || this.state === 'drec' || this.state === 'hurt' || this.state === 'dodge') this.fireInput(dt);
    if (tv) { const k = 1 - Math.exp(-22 * dt); this.vx = lerp(this.vx, tv.x, k); this.vy = lerp(this.vy, tv.y, k); }
    else if (this.state !== 'dodge') { const k = Math.exp(-9 * dt); this.vx *= k; this.vy *= k; }
    World.move(this, this.vx * dt, this.vy * dt);
    if (this.yankT > 0) { this.yankT -= dt; World.move(this, this.yx * dt, this.yy * dt); } // the whip pulls you to something too heavy to swing
    const spd = Math.hypot(this.vx, this.vy); if (spd > 30) this.walk += dt * spd / 28;

    if (this.stDelay > 0) this.stDelay -= dt;
    else if (this.state !== 'dodge') this.st = Math.min(this.maxSt, this.st + PLAYER.stRegen * dt);
  }

  actions(limited) {
    const I = Input, S = G.save;
    if (I.take('dodge')) { if (this.canSpend()) { this.startDodge(); return true; } Sfx.play('empty'); }
    if (G.swing && I.take('light')) { G.releaseSwing(); return true; } // swinging something: a click lets it fly
    if (I.peek('light') && this.canSpend()) {
      I.take('light'); const fin = G.finisherTarget();
      if (fin) this.startFinisher(fin); // a broken enemy in reach: the click is the finisher
      else if (limited === 'drec') this.startAttack('dstrike', this.weapon.dstrike);
      else this.startAttack('light');
      return true;
    }
    if (limited) return false;
    if (I.take('heal')) {
      if (S.inj > 0 && this.hp < this.maxHp) { this.state = 'heal'; this.t = 0; return true; }
      Sfx.play('empty'); if (S.inj <= 0) G.toast('No injectors left — rest at a Resonance Station', 1.4);
    }
    if (I.take('swap')) {
      if (S.slots[1 - S.active]) { G.releaseSwing(); this.state = 'swap'; this.t = 0; this.swapped = false; Sfx.play('swing'); return true; }
      G.toast('Only one melee weapon equipped', 1.2);
    }
    if (I.take('interact')) { G.interact(); if (this.state !== 'free') return true; }
    return false;
  }
  tryAbility() {
    const ab = this.weapon.ability;
    if (this.res >= this.abCost()) return this.startAbility();
    G.toast(`${ab.name} needs ${this.abCost()} Resonance — earn it by landing hits`, 1.6); Sfx.play('empty'); return false;
  }

  startDodge() {
    const m = this.mv;
    this.dodgeDir = m.l ? Math.atan2(m.y, m.x) : this.face + Math.PI;
    this.state = 'dodge'; this.t = 0; this.atk = null; this.queued = null;
    // chained dodges get more expensive: 18, 29, 40, 50…
    this.dchain = G.time - (this.lastDodge ?? -9) < PLAYER.chainWindow ? (this.dchain || 0) + 1 : 0; this.lastDodge = G.time;
    this.iframeT = Math.max(this.iframeT, this.dchain ? PLAYER.dodgeIframeChain : PLAYER.dodgeIframe); this.iframe = true; // a sliver of invulnerability, less when mashed
    this.lastDodgeCost = Math.min(this.st, PLAYER.dodgeCost * (1 + PLAYER.chainMul * this.dchain)); this.deadeyeUsed = false;
    this.useSt(PLAYER.dodgeCost * (1 + PLAYER.chainMul * this.dchain)); this.stDelay = Math.max(this.stDelay, PLAYER.dodgeDelay);
    if (G.perk('after')) G.spawnDecoy(this);
    if (this.dchain >= 2) G.toastOnce('dchain', 'Back-to-back dodges cost more stamina each time.');
    Sfx.play('dodge');
  }

  startAttack(kind, spec) {
    const W = this.weapon; let a;
    if (kind === 'light') {
      if (this.comboT <= 0 && this.state !== 'attack') this.combo = 0;
      a = W.light[this.combo % W.light.length]; this.comboIdx = this.combo; this.combo = (this.combo + 1) % W.light.length;
    } else { a = spec; this.comboIdx = 0; }
    this.isCounter = kind === 'dstrike' && this.closeCall > 0; if (this.isCounter) this.closeCall = 0;
    this.atk = Object.assign({ kind }, a); this.state = 'attack'; this.t = 0; this.hitSet = new Set();
    this.charge = 0; this.chargeHold = false; this.activeFired = false; this.comboT = 0;
    this.face = this.aim; this.target = this.laneTarget(a); this.useSt(this.frenzyT > 0 ? 0 : a.st || 0);
    if (a.w >= .3) for (const e of G.enemies) if (e.d.agile && !e.dead && dist(this, e) < (a.reach || a.radius) + e.r + 70) e.threat();
  }

  updAttack(dt) {
    const a = this.atk, I = Input, W = this.weapon, rec = a.w + a.a, end = rec + a.r;
    if (this.t < a.w) { this.face = this.aim; this.target = this.laneTarget(a); this.hyper = !!W.hyper && this.t > a.w * .4; }
    else if (this.t < rec) {
      if (!this.activeFired) { this.activeFired = true; this.onActive(); }
      this.hyper = !!W.hyper; this.doHits();
    }
    const k = Math.exp(-8 * dt); this.vx *= k; this.vy *= k;
    // dodge is the escape button: any attack can be dodge-cancelled outside its hit frames (the Hammer keeps its commitment)
    const canCancel = W.kinetic ? (this.t < a.w * W.early || this.t >= rec + a.cancel) : (this.t < a.w || this.t >= rec);
    if (canCancel) {
      if (I.peek('dodge') && this.canSpend()) { I.take('dodge'); this.startDodge(); return; }
    }
    // a click anywhere during the swing is remembered and fires the moment the chain window opens
    if (I.take('light', 1)) this.queued = 'light';
    if (this.queued && this.t >= rec + a.r * .25 && a.kind !== 'ability' && this.canSpend()) {
      const q = this.queued; this.queued = null; const fin = q === 'light' && G.finisherTarget();
      if (fin) this.startFinisher(fin); else this.startAttack(q); return;
    }
    if (this.t >= end) { this.state = 'free'; this.t = 0; this.comboT = .4; this.atk = null; this.queued = null; }
  }

  onActive() {
    const a = this.atk, W = this.weapon;
    if (a.lunge) {
      let L = a.lunge; const t = this.target;
      if (t && !t.dead) L *= clamp((dist(this, t) - t.r - this.r - 8) / 40, .15, 1.25);
      this.vx = Math.cos(this.face) * L; this.vy = Math.sin(this.face) * L;
    }
    Sfx.play(a.kind === 'light' || a.kind === 'dstrike' ? 'swing' : 'heavy');
    if (a.kind === 'light' && this.comboIdx === W.light.length - 1 && G.perk('arc')) { // Arc Thrust: the chain's last hit throws a slash
      const f = this.face;
      G.projs.push({ x: this.x + Math.cos(f) * 24, y: this.y + Math.sin(f) * 24, vx: Math.cos(f) * 760, vy: Math.sin(f) * 760, r: 14, life: .34, owner: 'p', slash: true, melee: true,
        dmg: a.dmg * this.strMul * .8, stg: a.stg * .6, pen: W.armorPen, col: W.col, hitSet: new Set(this.target ? [this.target] : []) });
    }
    const ox = this.x + Math.cos(this.face) * (a.offset || 0), oy = this.y + Math.sin(this.face) * (a.offset || 0);
    if (a.quake) { G.shake(a.kind === 'ability' ? 10 : 7); G.ring(ox, oy, a.radius, '#ffd9a8'); G.burst(ox, oy, 18, '#b08a60', 220, 3, .6); Sfx.play('slam'); }
    // cracked rock: only the last hit of a full light combo breaks it
    const comboEnd = a.kind === 'light' && this.comboIdx === W.light.length - 1, pts = [];
    if (a.aoe) { for (let k = 0; k < 12; k++) pts.push([ox + Math.cos(k / 12 * TAU) * a.radius * .8, oy + Math.sin(k / 12 * TAU) * a.radius * .8]); pts.push([ox, oy]); }
    else for (const f of [.45, .8, 1.05]) pts.push([this.x + Math.cos(this.face) * a.reach * f, this.y + Math.sin(this.face) * a.reach * f]);
    for (const [px, py] of pts) {
      const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      const tv = World.get(tx, ty); if (tv !== 2 && tv !== 7) continue;
      if (comboEnd) G.breakWall(tx, ty);
      else if (tv === 7) { Sfx.play('hit'); G.burst(px, py, 5, '#5f8f4a', 120, 2, .3); G.toastOnce('bramble', `Brambles. Land a full ${W.light.length}-hit combo to cut through.`); }
      else { Sfx.play('armor'); G.burst(px, py, 5, '#d9b48a', 120, 2, .3); G.toastOnce('crack', `This rock is cracked. Land a full ${W.light.length}-hit combo on it to break it.`); }
      break;
    }
  }

  doHits() {
    const a = this.atk, W = this.weapon, cm = 1 + (a.charge ? .6 * this.charge / a.charge : 0);
    const ox = this.x + Math.cos(this.face) * (a.offset || 0), oy = this.y + Math.sin(this.face) * (a.offset || 0);
    for (const e of G.enemies) {
      if (e.dead || e.dormant || this.hitSet.has(e)) continue;
      let hit = false;
      if (a.aoe) hit = Math.hypot(e.x - ox, e.y - oy) <= a.radius + e.r;
      else {
        const dx = e.x - this.x, dy = e.y - this.y, fx = Math.cos(this.face), fy = Math.sin(this.face);
        const along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
        hit = along > -e.r * .5 && along <= a.reach + e.r && side <= a.width / 2 + e.r;
      }
      const ea = angTo(e, this); // line of sight to the enemy's near edge, not its centre
      if (!hit || !World.los(this.x, this.y, e.x + Math.cos(ea) * e.r * .8, e.y + Math.sin(ea) * e.r * .8)) continue;
      this.hitSet.add(e);
      const ctr = this.isCounter ? 2 : 1, marked = e.markT > 0; // Mark: the next melee hit on a marked enemy lands hard
      const blow = { dmg: a.dmg * this.strMul * cm * ctr * (marked ? 1.5 : 1), stg: a.stg * cm * (this.isCounter ? 1.5 : 1) + (marked ? e.d.poise * .35 : 0), kinetic: !!W.kinetic, pen: W.armorPen, from: this, fast: !!W.fast, backstab: !!a.rift };
      if (marked) { e.markT = 0; G.num(e.x, e.y - e.r - 40, 'Marked', '#ffd27a'); G.ring(e.x, e.y, e.r + 12, '#ffd27a'); }
      e.takeHit(blow);
      if (W.hook && !e.dead) G.hook(e, a);
      if (this.isCounter && G.perk('echo')) G.echoes.push({ t: .3, e, x: this.x, y: this.y, face: this.face, w: this.wkey, reach: a.reach || 60, hit: Object.assign({}, blow, { from: { x: this.x, y: this.y } }) });
      this.res = Math.min(100, this.res + (a.kind === 'light' ? 3 : 6) + (this.isCounter ? 12 : 0));
      if (this.isCounter) {
        G.num(e.x, e.y - e.r - 26, 'Counter', '#7ff7e4'); G.hitstop = .11; Sfx.play('core'); G.ring(e.x, e.y, e.r + 16, '#7ff7e4');
      }
      G.hitstop = Math.max(G.hitstop, a.kind === 'light' ? .045 : .085);
    }
  }

  // Nearest enemy inside the thrust's lane. Never changes direction; only shortens the lunge so you stop at it.
  laneTarget(a) {
    if (a.aoe || a.pierce) return null;
    const fx = Math.cos(this.face), fy = Math.sin(this.face); let best = null, bd = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.dormant || !World.los(this.x, this.y, e.x, e.y)) continue; // never aim at something behind a wall
      const dx = e.x - this.x, dy = e.y - this.y, along = dx * fx + dy * fy, side = Math.abs(dx * fy - dy * fx);
      if (along > 0 && along < a.reach + e.r + 60 && side <= a.width / 2 + e.r && along < bd) { bd = along; best = e; }
    }
    return best;
  }

  startAbility() {
    const W = this.weapon, ab = W.ability;
    let tgt = null;
    if (ab.rift) {
      // the locked target only counts when it is in reach and in sight, like any other
      const L = this.lock; tgt = L && dist(this, L) < 320 && World.los(this.x, this.y, L.x, L.y) ? L : null;
      if (!tgt) { let best = 280; for (const e of G.enemies) { if (e.dead || e.dormant) continue; const d = dist(this, e); if (d < best && World.los(this.x, this.y, e.x, e.y)) { best = d; tgt = e; } } }
      if (!tgt) { G.toast('Rift Step needs an enemy within reach', 1.2); return false; }
      const off = tgt.r + this.r + 8; let nx = 0, ny = 0, ok = false;
      for (const o of [0, .6, -.6, 1.2, -1.2, Math.PI]) {
        const a = tgt.face + Math.PI + o; nx = tgt.x + Math.cos(a) * off; ny = tgt.y + Math.sin(a) * off;
        if (!World.solidPx(nx, ny) && World.los(tgt.x, tgt.y, nx, ny) && World.los(this.x, this.y, nx, ny)) { ok = true; break; }
      }
      if (!ok) { G.toast('No room to step', 1); return false; }
      G.ghost(this); G.burst(this.x, this.y, 12, '#cdb8ff', 160, 2, .4);
      this.x = nx; this.y = ny; World.collide(this); this.aim = angTo(this, tgt); this.iframeT = .2;
      G.burst(this.x, this.y, 12, '#cdb8ff', 160, 2, .4);
    }
    this.res -= this.abCost();
    if (ab.pierce) this.iframeT = .35;
    this.startAttack('ability', ab);
    Sfx.play('ability');
    return true;
  }

  // E: a tap fires. With Overcharge, fire on release, and holding past PISTOL.chargeT fires a charged shot.
  fireInput(dt) {
    const I = Input;
    if (!G.perk('overcharge')) { if (I.take('fire')) this.shoot(false); return; }
    if (I.take('fire')) this.shotHold = 0;
    if (this.shotHold == null) return;
    if (I.down.fire) {
      const was = this.shotHold; this.shotHold += dt;
      if (was < PISTOL.chargeT && this.shotHold >= PISTOL.chargeT) { Sfx.play('chargeup'); G.ring(this.x, this.y, 22, '#8ff7ff'); }
    } else { const over = this.shotHold >= PISTOL.chargeT; this.shotHold = null; this.shoot(over); }
  }
  shoot(over) {
    if (this.fireCd > 0) return;
    const S = G.save, cost = over ? PISTOL.overCost : 1;
    if (S.ammo <= 0) { Sfx.play('empty'); G.toast('Out of pulse rounds — rest at a station or find a cache', 1.4); return; }
    if (over && S.ammo < cost) over = false; // not enough for a charged shot: fire a plain one
    const tri = this.state === 'dodge' && G.perk('deadeye') && !this.deadeyeUsed; // Deadeye: three for one, mid-dodge
    if (tri) { this.deadeyeUsed = true; G.slowT = Math.max(G.slowT, .35); G.num(this.x, this.y - 30, 'Deadeye', '#8ff7ff'); }
    if (this.state === 'free') this.face = this.aim;
    for (const off of tri ? [-.1, 0, .1] : [0]) {
      const a = this.aim + off + rand(-.03, .03), sp = over ? 1300 : PISTOL.speed;
      G.projs.push({ x: this.x + Math.cos(a) * 16, y: this.y + Math.sin(a) * 16, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, owner: 'p', bullet: true,
        r: over ? 7 : 4, life: over ? .7 : PISTOL.life, dmg: over ? PISTOL.overDmg : PISTOL.dmg, stg: over ? PISTOL.overStg : PISTOL.stg, stgPct: over ? PISTOL.overPoise : 0,
        hitSet: over ? new Set() : null, col: over ? '#d8ffff' : '#8ff7ff' });
    }
    S.ammo -= over ? PISTOL.overCost : 1; this.fireCd = PISTOL.cd; this.slowT = .22; this.muzzle = .06; Sfx.play(over ? 'bigshot' : 'shot');
    if (over) G.shake(4);
  }

  startFinisher(e) {
    this.state = 'finisher'; this.t = 0; this.fin = e; this.face = angTo(this, e); this.finDone = false; this.iframeT = .8; this.atk = null;
    this.finSp = Math.max(260, (dist(this, e) - e.r - this.r - 8) / .22); // Executioner's Leap: close the gap in time
  }
  updFinisher(dt) {
    const e = this.fin; this.vx *= .8; this.vy *= .8;
    if (!this.finDone && e.dead) { this.state = 'free'; this.t = 0; this.fin = null; return; } // something else killed it first
    if (this.t < .3 && dist(this, e) > e.r + this.r + 8) { const a = angTo(this, e); this.vx = Math.cos(a) * this.finSp; this.vy = Math.sin(a) * this.finSp; if (this.finSp > 300) G.ghost(this); }
    if (!this.finDone && this.t >= .32) {
      this.finDone = true;
      const dmg = e.d.boss ? 90 + e.maxHp * .04 : e.d.mini ? 70 + e.maxHp * .08 : Math.max(60, e.maxHp * .45);
      e.takeFinisher(dmg * this.strMul);
      if (G.perk('shatter')) { // the finisher blows outward and cracks everything nearby
        G.waves.push({ owner: 'p', x: e.x, y: e.y, r: e.r, max: e.r + 150, speed: 520, thick: 20, dmg: 22, stg: 10, stgPct: .45, hitSet: new Set([e]), col: '#ffd9a8' });
        G.burst(e.x, e.y, 30, '#ffd9a8', 340, 3, .6); G.shake(14);
      }
      if (G.perk('frenzy')) { this.frenzyT = 5; G.num(this.x, this.y - 50, 'Frenzy', '#ff9a3c'); Sfx.play('ability'); }
      this.res = Math.min(100, this.res + 15); G.hitstop = .14; G.shake(10); Sfx.play('finisher');
    }
    if (this.t >= .75) { this.state = 'free'; this.t = 0; }
  }

  hurt(dmg, src, kb) {
    this.hp -= dmg; this.flash = .15; this.regenT = 0;
    G.num(this.x, this.y - 22, Math.round(dmg), '#ff6b5a'); Sfx.play('hurt'); G.shake(6); G.hitstop = Math.max(G.hitstop, .06);
    G.burst(this.x, this.y, 8, '#ff6b5a', 180, 2, .4);
    if (this.hp <= 0) { this.hp = 0; this.state = 'dead'; this.t = 0; G.onDeath(); return; }
    if (!this.hyper) {
      if (this.state === 'heal') G.toast('Injection interrupted', 1);
      this.state = 'hurt'; this.t = 0; this.atk = null;
      const a = angTo(src, this); this.vx = Math.cos(a) * kb; this.vy = Math.sin(a) * kb;
    }
  }

  // ── Drawing
  // How the weapon is held this frame. Thrusts: pulled back in the wind-up, driven out on the hit, eased back after.
  // Overhead blows (aoe): lifted (foreshortened, seen from above) in the wind-up, then slammed down in front.
  weaponPose() {
    const a = this.atk, W = this.weapon, lead = this.comboIdx % 2;
    if (this.state === 'finisher') return { ext: this.finExt(), len: 1, lead: 0 };
    if (this.state !== 'attack' || !a) return { ext: 0, len: 1, lead };
    const T = this.t, act = a.w + a.a;
    if (W.key === 'whip') { // the lash: coiled back in the wind-up, cracked out to full reach, then reeled in
      const wk = T < a.w ? 0 : T < act ? Math.min(1, (T - a.w) / (a.a * .6)) : Math.max(0, 1 - (T - act) / (a.r * .6));
      return { ext: T < a.w ? -5 * T / a.w : 0, len: 1, lead, wk, reach: a.reach };
    }
    if (a.aoe) {
      if (T < a.w) { const k = T / a.w; return { ext: -4 * k, len: lerp(1, .38, k), lead }; }
      if (T < act) { const k = Math.min(1, (T - a.w) / (a.a * .4)); return { ext: 6 * k, len: lerp(.38, 1.12, k), lead }; }
      return { ext: lerp(6, 0, Math.min(1, (T - act) / a.r)), len: lerp(1.12, 1, Math.min(1, (T - act) / .15)), lead };
    }
    const out = clamp(a.reach - Player.BLADE[W.key], 6, 28);
    if (T < a.w) return { ext: -7 * T / a.w, len: 1, lead };
    if (T < act) return { ext: lerp(-7, out, Math.min(1, (T - a.w) / (a.a * .5))), len: 1, lead };
    return { ext: lerp(out, 0, Math.min(1, (T - act) / a.r)), len: 1, lead };
  }
  finExt() { return this.t < .32 ? -8 + 30 * this.t / .32 : lerp(22, 0, Math.min(1, (this.t - .32) / .4)); }
  draw(g) {
    const W = this.weapon, white = this.flash > 0, bob = Math.sin(this.walk) * 1.5;
    g.save(); g.translate(this.x, this.y);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(0, 7, 14, 7, 0, 0, TAU); g.fill();
    if (this.state === 'dodge') g.scale(1.08, .9);
    if (this.state === 'dodge' && this.iframeT > 0) { g.fillStyle = 'rgba(200,255,248,.35)'; g.beginPath(); g.arc(0, 0, 22, 0, TAU); g.fill(); } // the invulnerable instant
    g.rotate(this.face);
    if (this.frenzyT > 0) { const gr = g.createRadialGradient(0, 0, 6, 0, 0, 30); gr.addColorStop(0, `rgba(255,140,60,${.25 + .15 * Math.sin(G.time * 20)})`); gr.addColorStop(1, 'rgba(255,140,60,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 30, 0, TAU); g.fill(); }
    // charge glow
    if (this.state === 'attack' && this.charge > 0) { g.fillStyle = `rgba(255,220,160,${.15 + .25 * this.charge / (this.atk.charge || 1)})`; g.beginPath(); g.arc(0, 0, 24, 0, TAU); g.fill(); }
    // legs
    g.fillStyle = '#3d3430'; g.fillRect(-4 + bob, -7, 8, 4); g.fillRect(-4 - bob, 3, 8, 4);
    if (this.state === 'attack' || this.state === 'finisher') this.drawWeapon(g, W, this.weaponPose(), true); // the weapon is out only while striking
    // cloak
    g.fillStyle = white ? '#fff' : '#e1d6c1';
    g.beginPath(); g.moveTo(9, 0); g.quadraticCurveTo(5, -14, -11, -11); g.lineTo(-15, -3); g.lineTo(-15, 3); g.lineTo(-11, 11); g.quadraticCurveTo(5, 14, 9, 0); g.fill();
    g.fillStyle = white ? '#fff' : '#b9ab92'; g.beginPath(); g.moveTo(-11, -11); g.lineTo(-15, -3); g.lineTo(-15, 3); g.lineTo(-11, 11); g.lineTo(-8, 0); g.fill();
    g.fillStyle = '#21a594'; g.beginPath(); g.ellipse(-1, 0, 5, 10, 0, 0, TAU); g.fill();
    g.fillStyle = '#3a3330'; g.beginPath(); g.arc(1, 0, 6.5, 0, TAU); g.fill();
    g.fillStyle = '#7ff7e4'; g.fillRect(4, -3.5, 3, 7);
    if (this.muzzle > 0) { this.muzzle -= 1 / 60; g.fillStyle = '#c8ffff'; g.beginPath(); g.arc(18, 6, 5, 0, TAU); g.fill(); }
    g.restore();
    if (this.shotHold != null && this.shotHold > .08) { // Overcharge: the ring fills as the shot charges
      const k = Math.min(1, this.shotHold / PISTOL.chargeT); g.strokeStyle = k >= 1 ? '#d8ffff' : 'rgba(143,247,255,.7)'; g.lineWidth = k >= 1 ? 3 : 2;
      g.beginPath(); g.arc(this.x, this.y, 30, -Math.PI / 2, -Math.PI / 2 + TAU * k); g.stroke();
    }
    if (this.closeCall > 0) { g.strokeStyle = `rgba(127,247,228,${.5 + .5 * Math.sin(G.time * 30)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(this.x, this.y, 24, 0, TAU); g.stroke(); }
    if (this.state === 'heal') { g.strokeStyle = '#5ff2d6'; g.lineWidth = 3; g.beginPath(); g.arc(this.x, this.y, 20, -Math.PI / 2, -Math.PI / 2 + TAU * this.t / PLAYER.healTime); g.stroke(); }
  }
  // pose: from weaponPose(); arm: draw the arm(s) from the body to the grip, so the weapon never floats
  drawWeapon(g, W, pose = {}, arm = false) {
    const ext = pose.ext || 0, len = pose.len ?? 1;
    const armTo = (y, x) => { if (!arm) return; g.strokeStyle = '#b9ab92'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(1, y * .6); g.lineTo(Math.max(3, x), y); g.stroke(); g.lineCap = 'butt'; };
    g.save();
    if (W.key === 'monoblade') {
      armTo(0, 8 + ext); g.translate(ext, 0);
      g.fillStyle = '#5b4a40'; g.fillRect(6, -2, 8, 4);
      g.fillStyle = W.col; g.beginPath(); g.moveTo(14, -2.2); g.lineTo(52, -1); g.lineTo(56, 0); g.lineTo(52, 1); g.lineTo(14, 2.2); g.fill();
      g.fillStyle = 'rgba(95,242,214,.7)'; g.fillRect(16, -.6, 30, 1.2);
    } else if (W.key === 'daggers') { // both point forward; the striking hand leads, the other stays cocked
      for (const s of [-1, 1]) {
        const leads = (s > 0) === (pose.lead === 1), e = leads ? ext : ext * .3 - 3, y = s * 5;
        armTo(y, 6 + e); g.save(); g.translate(e, y);
        g.fillStyle = '#4a3f52'; g.fillRect(3, -1.5, 6, 3); g.fillStyle = W.col; g.beginPath(); g.moveTo(9, -2); g.lineTo(28, 0); g.lineTo(9, 2); g.fill(); g.restore();
      }
    } else if (W.key === 'whip') { // a hilt, and a segmented green blade that cracks out to the lash's full reach
      armTo(0, 8 + ext); g.translate(ext, 0);
      g.fillStyle = '#231a16'; g.fillRect(5, -3, 11, 6); g.fillStyle = '#6a8a4a'; g.fillRect(6, -2, 9, 4);
      const L = 18 + (pose.wk || 0) * ((pose.reach || 150) - 34), n = Math.max(3, Math.round(L / 9));
      g.strokeStyle = '#2a3a1e'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(16, 0);
      for (let i = 1; i <= n; i++) { const k = i / n; g.lineTo(16 + L * k, Math.sin(k * 6 + G.time * 20) * 3 * (pose.wk || 0) * (1 - k)); } g.stroke();
      g.strokeStyle = W.col; g.lineWidth = 2; g.stroke(); g.lineCap = 'butt';
      g.fillStyle = '#e8f8d0'; g.beginPath(); g.moveTo(16 + L, -3); g.lineTo(16 + L + 8, 0); g.lineTo(16 + L, 3); g.fill();
    } else {
      armTo(0, 8 + ext * len); g.translate(ext, 0); g.scale(len, 1 + (1 - Math.min(1, len)) * .6); // foreshortened when lifted overhead
      g.fillStyle = '#231a16'; g.fillRect(5, -3, 37, 6); // the haft: dark outline, light wood, so it reads on any ground
      g.fillStyle = '#b48c62'; g.fillRect(6, -2, 36, 4); g.fillStyle = 'rgba(255,235,200,.45)'; g.fillRect(6, -2, 36, 1.2);
      g.fillStyle = '#231a16'; g.fillRect(39, -13, 16, 26);
      g.fillStyle = '#8b8f96'; g.fillRect(40, -12, 14, 24);
      g.fillStyle = '#d8842f'; g.fillRect(44, -12, 4, 24);
      g.fillStyle = 'rgba(255,207,158,.9)'; g.fillRect(52, -10, 3, 20);
    }
    g.restore();
  }

}
