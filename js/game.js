'use strict';
// ── Game: loop, combat resolution, effects, camera, HUD, stations, death and the boss encounter
const SAVE_KEY = 'echoes-frontier-v1';
const T2P = (t) => (t + .5) * TILE;
function freshSave() {
  return { xp: 0, level: 1, lv: { vit: 0, end: 0, str: 0 }, owned: ['monoblade'], slots: ['monoblade', null], active: 0, maxInj: PLAYER.injectors, inj: PLAYER.injectors, ammo: 16,
    taken: {}, broken: {}, cleared: {}, minis: {}, perks: {}, hud: {}, sp: 0, vigor: 0, seen: '', q: {}, ammoBonus: 0, stations: { crash: true }, station: 'crash', bossDead: false, core: false, deaths: 0, playTime: 0 };
}
const regionAt = (tx, ty) => REGIONS.find(r => tx >= r.x0 && tx < r.x1 && ty >= r.y0 && ty < r.y1) || null;
// Resonance Stations are safe ground: nothing spawns near them and enemies won't follow you onto them
const SAFE_SPAWN = 9, SAFE_CHASE = 7;
G.safeAt = (x, y, r = SAFE_CHASE) => STATIONS.some(s => Math.hypot(x / TILE - s.x - .5, y / TILE - s.y - .5) < r);
const levelCost = l => Math.round(300 * Math.pow(1.15, l - 1));

Object.assign(G, {
  time: 0, enemies: [], projs: [], echoes: [], decoy: null, parts: [], nums: [], rings: [], waves: [], decals: [], ghosts: [], toasts: [],
  hitstop: 0, slowT: 0, hazards: [], perkPending: 0, shakeV: 0, cam: { x: 0, y: 0 }, mouseW: { x: 0, y: 0 }, uiOpen: false, banner: null, region: null,
  boss: null, bossSealed: false, bossActive: false, once: {}, stats: { kills: 0 }, dark: 0, hpTrail: 100, dying: false, deathT: 0, running: false, ended: false,

  // ── setup
  init() {
    this.cv = document.getElementById('c'); this.g = this.cv.getContext('2d');
    this.lc = document.createElement('canvas'); this.lg = this.lc.getContext('2d');
    Input.init(this.cv);
    const fit = () => {
      this.dpr = Math.min(2, window.devicePixelRatio || 1); this.cw = innerWidth; this.ch = innerHeight;
      this.cv.width = Math.round(this.cw * this.dpr); this.cv.height = Math.round(this.ch * this.dpr);
      this.scale = clamp(Math.min(this.cw / 1000, this.ch / 640), .55, 1.6);
      this.us = clamp(Math.min(this.cw / 1280, this.ch / 760), .72, 1.2);
    };
    fit(); addEventListener('resize', fit);
    const autoPause = () => { if (this.running && !this.uiOpen && !this.ended) UI.open('pause'); };
    addEventListener('blur', autoPause); document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
    UI.init();
    let last = now();
    const loop = () => { const t = now(), dt = Math.min(.05, t - last); last = t; if (this.running) { if (!this.uiOpen) this.update(dt); this.render(); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  },
  loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.lv) {
        const f = freshSave(), o = Object.assign(f, s, { cleared: s.cleared || {}, minis: s.minis || {}, perks: s.perks || {}, q: s.q || {} });
        let refund = 0; for (const k in o.perks) if (!PERKS.some(p => p.id === k)) { delete o.perks[k]; refund++; } // retired skills give their point back
        // saves from before the skill tree: one point per guardian and the Excavator, minus skills already taken
        if (!s.hud) o.hud = { res: true, pistol: true, inj: true, weapon: true }; // saves from before the HUD built up: show it all
        if (s.drop) { o.xp += s.drop.amt || 0; o.drop = null; } // experience used to drop where you died; give it back
        if (s.read && s.read.scout) o.taken.drum = true; // the old scout-drone log already gave its ammunition drum
        if (s.sp === undefined) o.sp = Math.max(0, Object.keys(o.minis).length + (o.bossDead ? 1 : 0) - Object.keys(o.perks).length);
        else o.sp += refund;
        return o;
      }
    } catch (e) { }
    return null;
  },
  persist() { try { this.save.seen = this.packSeen(); this.save.seenW = World.W; localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { } },
  // ── explored map: one bit per tile, revealed around you as you walk, kept in the save
  packSeen() {
    if (!this.seen || typeof btoa === 'undefined') return this.save.seen || '';
    const b = new Uint8Array(Math.ceil(this.seen.length / 8)); for (let i = 0; i < this.seen.length; i++) if (this.seen[i]) b[i >> 3] |= 1 << (i & 7);
    let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s);
  },
  unpackSeen(str, oldW = World.W) { // oldW: the map width the save was written with (saves from before the Verdant: 150)
    const W = World.W, n = W * World.H, out = new Uint8Array(n), m = oldW * World.H;
    try { if (str && typeof atob !== 'undefined') { const s = atob(str); for (let i = 0; i < m; i++) if (s.charCodeAt(i >> 3) & (1 << (i & 7))) { const x = i % oldW, y = (i / oldW) | 0; if (x < W) out[y * W + x] = 1; } } } catch (e) { }
    return out;
  },
  reveal(px, py, r = 10) {
    const cx = Math.floor(px / TILE), cy = Math.floor(py / TILE), W = World.W;
    for (let y = Math.max(0, cy - r); y <= Math.min(World.H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) this.seen[y * W + x] = 1;
  },
  wipe() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } },
  start(save) {
    this.save = save || freshSave();
    World.build(this.save.broken); this.seen = this.unpackSeen(this.save.seen, this.save.seenW || 150); this.revealT = 0;
    const st = STATIONS.find(s => s.id === this.save.station) || STATIONS[0];
    this.player = new Player(T2P(st.x), T2P(st.y) + 40);
    this.cam.x = this.player.x; this.cam.y = this.player.y; this.hpTrail = this.player.hp;
    this.bossSealed = false; this.bossActive = false; this.dying = false; this.ended = false; this.region = null; this.endPending = null; this.perkPending = 0;
    this.parts = []; this.nums = []; this.rings = []; this.decals = []; this.ghosts = []; this.toasts = []; this.tipQ = []; this.hudTip = null;
    this.respawnEnemies(); this.running = true; Story.reset(); VStory.reset(); this.fadeIn = 0;
    if (!save) Intro.start();
    this.persist();
  },
  // keepRegion: the area you're resting in — its enemies are left exactly as they are (dead stay dead)
  // Guardians (mini-bosses) wait offstage in pendingMinis until every other enemy in their area is dead (see triggers)
  respawnEnemies(keepRegion) {
    const old = this.enemies; this.enemies = []; this.pendingMinis = [];
    SPAWNS.forEach(([t, x, y], i) => {
      const mini = ENEMY_DEFS[t].mini;
      if (mini && this.save.minis[t]) return; // mini-bosses stay dead
      if (keepRegion && regionAt(x, y) === keepRegion) { const e = old.find(o => o.spawn === i && !o.dead); if (e) this.enemies.push(e); else if (mini) this.pendingMinis.push({ t, x, y, i }); return; }
      if (G.safeAt(T2P(x), T2P(y), SAFE_SPAWN)) return;
      if (mini) { this.pendingMinis.push({ t, x, y, i }); return; }
      this.enemies.push(this.makeEnemy(t, x, y, i));
    });
    this.boss = null; World.clearTemp();
    if (!this.save.bossDead) { this.boss = new Excavator(T2P(130), T2P(64)); this.enemies.push(this.boss); }
    else if (!this.save.gardenerDead) { this.boss = new Gardener(T2P(GLADE.x), T2P(GLADE.y)); this.enemies.push(this.boss); }
    this.projs = []; this.waves = []; this.echoes = []; this.decoy = null;
    if (this.player) this.player.lock = null;
  },

  makeEnemy(t, x, y, i) { const e = new Enemy(t, T2P(x), T2P(y)); e.spawn = i; e.region = (regionAt(x, y) || {}).name; return e; },
  // the area is clear of everything else: its guardian arrives
  spawnMini(m) {
    const e = this.makeEnemy(m.t, m.x, m.y, m.i); this.enemies.push(e); this.pendingMinis = this.pendingMinis.filter(o => o !== m);
    this.burst(e.x, e.y, 40, e.d.ichor, 320, 4, 1); this.ring(e.x, e.y, 140, '#ffd27a'); this.shake(12); Sfx.play('roar');
    if (this.player && dist(e, this.player) < 760) e.aggro(); // it comes for you
    else { this.banner = { t: 0, title: e.d.name + ' has appeared', sub: 'Guardian of ' + e.region }; e.announced = true; }
    return e;
  },
  // ── effects
  shake(v) { this.shakeV = Math.max(this.shakeV, v); },
  burst(x, y, n, col, spd, size, life) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(.2, 1) * spd; this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * rand(.6, 1), max: life, col, s: size * rand(.6, 1.3) }); } if (this.parts.length > 700) this.parts.splice(0, this.parts.length - 700); },
  ring(x, y, r, col) { this.rings.push({ x, y, r, col, t: 0 }); },
  num(x, y, txt, col) { this.nums.push({ x, y, txt: String(txt), col, t: 0 }); },
  decal(x, y, r, col) { this.decals.push({ x, y, r, col, rot: rand(0, TAU) }); if (this.decals.length > 80) this.decals.shift(); },
  ghost(p) { this.ghosts.push({ x: p.x, y: p.y, face: p.face, t: 0 }); },
  toast(msg, dur = 2.4) { if (this.toasts.some(t => t.msg === msg)) return; this.toasts.push({ msg, t: 0, dur }); if (this.toasts.length > 4) this.toasts.shift(); },
  toastOnce(key, msg) { if (this.once[key]) return; this.once[key] = true; this.toast(msg, 3.6); },
  addXp(n) { this.save.xp += n; },
  // an enemy is hunting you: while this holds you can't use things, and nothing story-related starts
  engaged() { // only enemies near you that share your area or can see you count; one stuck behind a wall elsewhere doesn't
    const p = this.player; if (this.bossActive) return true;
    const reg = (regionAt(Math.floor(p.x / TILE), Math.floor(p.y / TILE)) || {}).name;
    return this.enemies.some(e => !e.dead && !e.dormant && e.state !== 'idle' && e.state !== 'return' && dist(e, p) < 700 && (e.region === reg || World.los(p.x, p.y, e.x, e.y)));
  },
  // out of danger, you slowly heal: no living enemy (or waiting guardian) in your area, nothing hunting you, and not hit lately
  areaClear() {
    const p = this.player, reg = (regionAt(Math.floor(p.x / TILE), Math.floor(p.y / TILE)) || {}).name;
    if (!reg) return true;
    return !this.enemies.some(e => !e.dead && !e.d.boss && e.region === reg) && !this.pendingMinis.some(m => (regionAt(m.x, m.y) || {}).name === reg);
  },
  regen(dt) {
    const p = this.player; p.regenT = (p.regenT || 0) + dt;
    if (p.state === 'dead' || this.dying || p.hp >= p.maxHp || p.regenT < PLAYER.regenDelay || this.engaged() || !this.areaClear()) return;
    p.hp = Math.min(p.maxHp, p.hp + PLAYER.regen * dt);
  },
  // ── the HUD builds up: each part appears (with a tip) the first time it matters. Saved in save.hud.
  TIP_T: 6,
  hudReveal(key, text) { const S = this.save; (S.hud || (S.hud = {}))[key] = true; this.tipQ = (this.tipQ || []).concat([{ key, text, t: 0 }]); this.persist(); },
  checkReveals(rdt) {
    const S = this.save, p = this.player, H = S.hud || (S.hud = {});
    if (!H.res && p.res > 0) this.hudReveal('res', 'Resonance fills as you land hits · F spends it on Weapon Special');
    if (!H.pistol && this.stats.kills > 0) this.hudReveal('pistol', 'E fires your Pulse Pistol · a shot interrupts an attack as it winds up');
    if (!H.inj && p.hp < p.maxHp) this.hudReveal('inj', 'Stand still and hold Space to use an injector and heal');
    if (!H.xp && S.minis.mother) this.hudReveal('xp', 'Experience · kills fill it · spend it at a Resonance Station to level up · dying costs a third');
    if (!H.weapon && S.slots[1]) this.hudReveal('weapon', 'Your second weapon · X swaps between them');
    if (!this.hudTip && this.tipQ && this.tipQ.length) { this.hudTip = this.tipQ.shift(); Input.clear(); } // shows next frame, with the game paused
  },
  perk(id) { return !!(this.save && this.save.perks[id]); },
  ammoMax() { return PISTOL.max + (this.save.ammoBonus || 0); },
  // Afterimage: a dodge leaves an echo of you; some nearby enemies go for it instead
  spawnDecoy(p) {
    const d = this.decoy = { x: p.x, y: p.y, r: p.r, face: p.face, t: 1 };
    for (const e of this.enemies) if (!e.dead && !e.dormant && (e.state === 'chase' || e.state === 'attack') && dist(e, d) < 500 && Math.random() < .6) e.lure = d;
  },
  popDecoy() {
    const d = this.decoy; if (!d) return; this.decoy = null;
    this.waves.push({ owner: 'p', x: d.x, y: d.y, r: 10, max: 110, speed: 420, thick: 16, dmg: 10, stg: 6, stgPct: .2, hitSet: new Set(), col: '#7ff7e4' });
    this.burst(d.x, d.y, 18, '#7ff7e4', 220, 2, .5); Sfx.play('core');
  },
  // how close you must be to finish a broken enemy (Executioner's Leap triples it)
  finRange(e) { return e.r + this.player.r + (this.perk('leap') ? 150 : 50); },
  // close call: an attack just missed you — the next dodge-strike within the window is a counter
  nearMiss() {
    const p = this.player; if (!p || p.state === 'dead') return;
    if (!(p.closeCall > 0)) {
      this.num(p.x, p.y - 30, 'Close call', '#7ff7e4'); Sfx.play('perfect');
      if (this.perk('slip') && !this.dying) { // Slipstream: a beat of slow time, and the dodge comes back free
        this.slowT = Math.max(this.slowT, .45);
        if (this.time - (p.lastDodge ?? -9) < 1.2 && p.lastDodgeCost) { p.st = Math.min(p.maxSt, p.st + p.lastDodgeCost); p.exhaust = 0; p.lastDodgeCost = 0; }
      }
    }
    p.closeCall = .8; this.toastOnce('counter', 'Close call! Click during or right after a dodge to counter-strike for double damage.');
  },
  finisherTarget() {
    const p = this.player; let best = null, bd = 1e9;
    for (const e of this.enemies) { if (e.dead || e.state !== 'broken') continue; const d = dist(p, e); if (d < this.finRange(e) && d < bd && World.los(p.x, p.y, e.x, e.y)) { bd = d; best = e; } }
    return best;
  },
  // falling rocks / mortar shells: red circles that land after a delay
  rockfall(target, spec, dmg, owner) {
    for (let i = 0; i < spec.n; i++) {
      let x = target.x, y = target.y;
      if (i > 0) for (let k = 0; k < 8; k++) { const a = rand(0, TAU), d = rand(spec.r * 1.2, spec.spread); x = target.x + Math.cos(a) * d; y = target.y + Math.sin(a) * d; if (!World.solidPx(x, y) && this.hazards.every(h => Math.hypot(h.x - x, h.y - y) > spec.r * 1.4)) break; }
      this.hazards.push({ x, y, r: spec.r, t: -i * .12, delay: spec.delay, dmg, owner, root: spec.roots }); // root: vines rise instead of a rock falling (looks only)
    }
  },

  // ── combat resolution: an enemy attack or projectile reaches the player
  hitPlayer(src, info) {
    const p = this.player; if (p.state === 'dead' || this.dying) return 'none';
    if (p.iframe) { if (p.state === 'dodge') this.nearMiss(); return 'dodged'; } // a well-timed dodge slips through, and counts as a close call
    p.hurt(info.dmg, info.from || src, info.kb ?? 220);
    this.noteHit(src);
    return 'hit';
  },
  // a snare: the vine drags you toward whatever threw it
  snare(e, s) {
    const p = this.player, a = angTo(p, e), d = dist(p, e), pull = Math.min(s.pull, Math.max(0, d - e.r - p.r - 30));
    p.vx = Math.cos(a) * pull * 4; p.vy = Math.sin(a) * pull * 4; World.move(p, Math.cos(a) * pull * .6, Math.sin(a) * pull * .6);
    this.num(p.x, p.y - 34, 'Snared', '#a8e07a');
  },
  // ── the Whip-Blade: a lash hooks an enemy and you swing it around you toward your cursor (see WHIP_SWING)
  swing: null,
  canSwing(e) { return !e.d.boss && !e.d.mini && !e.d.rooted; },
  hook(e, a) {
    if (e.dead || e.dormant) return; const p = this.player;
    if (!this.canSwing(e)) { // too heavy, or rooted: the lash yanks you to it instead
      const ang = angTo(p, e), room = dist(p, e) - e.r - p.r - 10; if (room < 30) return;
      const d = Math.min(room, WHIP_SWING.yank * .18); p.yankT = .18; p.yx = Math.cos(ang) * d / .18; p.yy = Math.sin(ang) * d / .18;
      this.num(e.x, e.y - e.r - 22, 'Yank', '#a8e07a'); return;
    }
    if (this.swing) return;
    e.atk = null; e.steps = null; e.state = 'swung'; e.t = 0; e.vx = e.vy = 0; if (e.trailT) e.trailT = null;
    this.swing = { e, t: 0, dur: a.hookTime || WHIP_SWING.time, spin: a.hookSpin || 1, ang: angTo(p, e), w: 0, len: dist(p, e), v: 0 };
    this.num(e.x, e.y - e.r - 22, 'Hooked', '#a8e07a'); Sfx.play('pickup');
    this.toastOnce('hook', 'Hooked! Move your cursor to swing it. Smash it into a wall, brambles or another enemy. Click to fling it.');
  },
  updSwing(dt) {
    const s = this.swing; if (!s) return; const p = this.player, e = s.e, W = WHIP_SWING;
    if (e.dead || p.state === 'dead' || this.dying || p.state === 'finisher' || p.wkey !== 'whip') { this.dropSwing(); return; }
    s.t += dt;
    const want = angDiff(s.ang, angTo(p, this.mouseW)), maxW = W.maxW * s.spin; // a spring toward the cursor: it overshoots, like a whip
    s.w = clamp(s.w + (want * W.spring * s.spin - s.w * W.damp) * dt, -maxW, maxW); s.ang += s.w * dt;
    s.len = lerp(s.len, W.len, 1 - Math.exp(-7 * dt)); s.v = Math.abs(s.w) * s.len;
    const nx = p.x + Math.cos(s.ang) * s.len, ny = p.y + Math.sin(s.ang) * s.len;
    const bumped = World.move(e, nx - e.x, ny - e.y);
    if (bumped) {
      if (s.v >= W.minV) { this.smash(e, s.v, World.touches(e, 7), null); this.dropSwing(); return; }
      s.ang = angTo(p, e); s.w *= -.3; // too slow to hurt: it just scrapes along
    }
    for (const o of this.enemies) if (o !== e && !o.dead && !o.dormant && dist(o, e) < o.r + e.r) {
      if (s.v >= W.minV) { this.smash(e, s.v, false, o); this.dropSwing(); return; }
    }
    if (s.t >= s.dur) this.releaseSwing();
  },
  releaseSwing() { // let go: it flies off along its swing
    const s = this.swing; if (!s) return; this.swing = null; const e = s.e;
    if (e.dead) return;
    const v = Math.min(WHIP_SWING.fling, s.v);
    if (v < 150) { e.state = 'stagger'; e.t = 0; e.stagDur = .3; return; }
    const a = s.ang + Math.sign(s.w || 1) * Math.PI / 2; e.state = 'flung'; e.t = 0; e.vx = Math.cos(a) * v; e.vy = Math.sin(a) * v;
    Sfx.play('swing');
  },
  dropSwing() { const s = this.swing; this.swing = null; if (s && !s.e.dead && s.e.state === 'swung') { s.e.state = 'stagger'; s.e.t = 0; s.e.stagDur = .4; } },
  // a swung or flung enemy hits a wall, brambles (thorns) or another enemy (o) at speed v
  smash(e, v, thorns, o) {
    const W = WHIP_SWING, p = this.player, base = (W.dmg + v * W.perV) * p.strMul * (thorns ? W.thorns : 1), stg = W.stg + v * W.stgPerV;
    const blow = (target, mul) => target.takeHit({ dmg: base * mul, stg: stg * mul, pen: 1, impact: true, from: p });
    blow(e, 1); if (o && !o.dead) { blow(o, W.other); const a = angTo(e, o); o.vx += Math.cos(a) * 320; o.vy += Math.sin(a) * 320; }
    if (!e.dead && (e.state === 'swung' || e.state === 'flung')) { e.state = 'stagger'; e.t = 0; e.stagDur = .6; e.vx = e.vy = 0; }
    this.num(e.x, e.y - e.r - 34, thorns ? 'Thorns!' : o ? 'Collision!' : 'Smash!', '#a8e07a');
    this.ring(e.x, e.y, e.r + 26, thorns ? '#7fb05a' : '#ffd27a'); this.burst(e.x, e.y, 16, thorns ? '#5f8f4a' : '#b08a60', 260, 3, .6);
    this.shake(9); this.hitstop = Math.max(this.hitstop, .1); Sfx.play('slam');
    p.res = Math.min(100, p.res + 10);
  },

  // What hit you, shown for a moment: the attack's zone lights up and a label names it
  ATK_NAMES: { combo: 'Cut', dash: 'Dash-cut', petal: 'Petals', mark: 'Lunge', whip: 'Whip', snare: 'Snare', gore: 'Gore', baton: 'Baton', flare: 'Flare', jerk: 'Lunge', lash: 'Lash', lash2: 'Lash', brood: 'Brood', brood2: 'Brood', burrow: 'Burrow', roots: 'Roots', roots2: 'Roots', drop: 'Drop', bite: 'Bite', slash: 'Slash', pounce: 'Pounce', flurry: 'Flurry', strike: 'Strike', bash: 'Shield bash', frenzy: 'Frenzy', slam: 'Slam', sweep: 'Sweep', leap: 'Leap', spray: 'Spray', spray5: 'Spray', crush: 'Crush', burrow: 'Burrow', cleave: 'Cleave', charge: 'Charge', quake: 'Quake', double: 'Double slam', stomp: 'Stomp', spin: 'Drill spin', discharge: 'Discharge' },
  noteHit(src) {
    let label = 'Hit', zone = null, from = src;
    if (src && src.label) label = src.label;
    else if (src instanceof Enemy) {
      const id = src.atk ? src.atk.id : '', s = src.steps && src.steps[src.step];
      label = `${src.name} · ${this.ATK_NAMES[id] || id || 'body'}`;
      if (s && !s.special) zone = src.zoneFlash && G.time < src.zoneFlash.until + .1 ? src.zoneFlash.z : src.zoneOf(s);
      else if (s && s.special === 'spin') zone = { kind: 'circle', cx: src.x, cy: src.y, R: src.r + 62 };
    } else if (src && src.owner === 'e') { const e = src.src; label = e && e.d ? `${e.d.name} · ${e.d.boss ? 'Discharge shard' : 'Spit'}` : 'Projectile'; }
    else if (src && src.delay !== undefined) { label = src.root ? 'Roots' : 'Falling rock'; zone = { kind: 'circle', cx: src.x, cy: src.y, R: src.r }; }
    else if (src && src.max !== undefined) label = src.gaps ? 'Shockwave · stand in a gap' : 'Shockwave';
    this.lastHit = { label, zone, x: from.x, y: from.y, t: 1.1 };
  },
  drawLastHit(g) {
    const h = this.lastHit; if (!h || h.t <= 0) return; const p = this.player, a = Math.min(1, h.t / .5);
    if (h.zone) { zonePath(g, h.zone); g.fillStyle = `rgba(255,60,40,${.22 * a})`; g.fill(); g.strokeStyle = `rgba(255,255,255,${.85 * a})`; g.lineWidth = 3; g.stroke(); }
    const ang = Math.atan2(h.y - p.y, h.x - p.x); // a chevron on your edge, pointing at what hit you
    if (Math.hypot(h.x - p.x, h.y - p.y) > 4) { g.save(); g.translate(p.x + Math.cos(ang) * 26, p.y + Math.sin(ang) * 26); g.rotate(ang); g.globalAlpha = a; g.fillStyle = '#ff5a4a'; g.beginPath(); g.moveTo(9, 0); g.lineTo(-4, -8); g.lineTo(-1, 0); g.lineTo(-4, 8); g.fill(); g.restore(); }
    g.save(); g.globalAlpha = a; g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; const w = g.measureText(h.label).width + 14;
    g.fillStyle = 'rgba(20,14,12,.78)'; g.fillRect(p.x - w / 2, p.y + 24, w, 18); g.fillStyle = '#ffb3a8'; g.fillText(h.label, p.x, p.y + 37); g.restore();
  },

  // ── shockwave rings always carry gaps you can stand in (the only way to survive one up close)
  GAP_W: .55,
  makeGaps(n) { const o = rand(0, TAU); return Array.from({ length: n }, (_, i) => o + i / n * TAU + rand(-.4, .4)); },
  inGap(a, gaps, slack = 0) { return !!gaps && gaps.some(g => Math.abs(angDiff(a, g)) < this.GAP_W / 2 + slack); },
  drawGapMarks(g, x, y, r, gaps, k) {
    if (!gaps) return;
    g.strokeStyle = `rgba(127,247,228,${.35 + .6 * k})`; g.lineWidth = 5; g.lineCap = 'round';
    for (const a of gaps) { g.beginPath(); g.arc(x, y, r, a - this.GAP_W / 2 + .05, a + this.GAP_W / 2 - .05); g.stroke(); }
    g.lineCap = 'butt';
  },

  breakWall(tx, ty) {
    const b = World.breakAt(tx, ty); if (!b) return;
    if (!b.temp) { this.save.broken[b.id] = true; this.persist(); }
    Sfx.play('break'); this.shake(10);
    const br = b.v === 7;
    for (const i of b.tiles) { const x = T2P(i % World.W), y = T2P(Math.floor(i / World.W)); this.burst(x, y, 8, br ? '#5f8f4a' : '#8a6a50', 220, 4, .8); }
    if (!b.temp) this.toast(br ? 'You hack through the brambles' : 'The rock gives way — a hidden passage', 2.6);
  },

  canTakePerk(P) { const S = this.save, r = perkReq(P); return !S.perks[P.id] && S.sp > 0 && (!r || !!S.perks[r.id]); },
  applyPerk(id) {
    const S = this.save, P = PERKS.find(p => p.id === id); if (!P || !this.canTakePerk(P)) return;
    S.perks[id] = true; S.sp--;
    Sfx.play('station'); this.toast(`${P.name}: ${P.desc}`, 3.5); this.persist();
  },
  toggleLock() {
    const p = this.player;
    const c = this.enemies.filter(e => !e.dead && !e.dormant && dist(p, e) < 480 && World.los(p.x, p.y, e.x, e.y));
    if (!c.length) { p.lock = null; return; }
    c.sort((a, b) => (dist(p, a) + Math.abs(angDiff(p.aim, angTo(p, a))) * 120) - (dist(p, b) + Math.abs(angDiff(p.aim, angTo(p, b))) * 120));
    if (!p.lock) p.lock = c[0];
    else { const i = c.indexOf(p.lock); p.lock = i < 0 ? c[0] : i + 1 < c.length ? c[i + 1] : null; }
  },

  // ── interaction
  nearInteract() {
    const p = this.player;
    return this.engaged() ? null : this.nearUse(p); // mid-fight, F is your weapon special even next to a station
  },
  // Everything you can use: x, y is its spot on the ground, reach how close F works, hr how near the cursor must be to hover it
  usables() {
    const S = this.save, out = [], V = Story.vance;
    out.push({ type: 'terminal', label: 'Use Relay K-7 terminal', x: T2P(RELAY.x), y: T2P(RELAY.y), reach: 64, hr: 44 });
    if (V && S.bossDead && !Story.q().deal) out.push({ type: 'vance', label: 'Talk to Vance', x: V.x, y: V.y, reach: 70, hr: 30 });
    for (const s of STATIONS) out.push({ type: 'station', s, label: S.stations[s.id] ? 'Rest at Resonance Station' : 'Attune Resonance Station', x: T2P(s.x), y: T2P(s.y), reach: 70, hr: 50 });
    for (const k of PICKUPS) if (!S.taken[k.id]) out.push({ type: 'pickup', k, x: T2P(k.x), y: T2P(k.y), reach: k.kind === 'ammo' ? 0 : 76, hr: 46,
      label: k.kind === 'ammo' ? `Take pulse rounds (+${k.n})` : k.kind === 'weapon' ? 'Take ' + WEAPONS[k.w].name : k.kind === 'vigor' ? 'Take Vigor graft' : k.kind === 'coil' ? 'Take relay coil' : k.kind === 'drum' ? 'Take pulse ammunition drum' : 'Take medical injector' });
    return out;
  },
  nearUse(p) { let best = null, bd = 1e9; for (const u of this.usables()) { const d = Math.hypot(p.x - u.x, p.y - u.y); if (u.reach && d < u.reach && d < bd) { bd = d; best = u; } } return best; }, // the nearest one F would use
  hoverUse() { // the usable thing under the cursor, if any (it floats about 12px above its spot)
    const m = this.mouseW; let best = null, bd = 1e9;
    for (const u of this.usables()) { const d = Math.min(Math.hypot(m.x - u.x, m.y - (u.y - 12)), Math.hypot(m.x - u.x, m.y - u.y)); if (d < u.hr && d < bd) { bd = d; best = u; } } // the item or its spot on the ground
    return best;
  },
  CLICK_REACH: 160, // how close you must be to use something by clicking it
  interact() { // F: use what's here, else the weapon special (finishers are a click)
    const it = this.nearInteract(); if (!it) { this.player.tryAbility(); return; }
    this.use(it);
  },
  use(it) {
    if (it.type === 'terminal') Story.useTerminal();
    else if (it.type === 'vance') Story.confront();
    else if (it.type === 'station') this.rest(it.s);
    else if (it.k.kind === 'ammo') this.takeAmmo(it.k);
    else this.takePickup(it.k);
  },
  // a click on something usable uses it instead of attacking (unless you're fighting, or a broken enemy wants finishing)
  clickUse() {
    const p = this.player, h = this.hover;
    if (!h || p.state === 'dead' || !Input.peek('light') || this.engaged() || this.finisherTarget()) return;
    Input.take('light');
    if (Math.hypot(p.x - h.x, p.y - h.y) <= Math.max(h.reach, this.CLICK_REACH)) this.use(h);
    else { this.num(h.x, h.y - 34, 'Too far', '#ffd27a'); Sfx.play('empty'); }
  },
  takeAmmo(k) {
    const S = this.save;
    if (S.ammo >= this.ammoMax()) { this.toast('Pulse rounds full — the cache will keep', 1.6); return; } // don't waste it
    S.taken[k.id] = true; S.ammo = Math.min(this.ammoMax(), S.ammo + k.n); Sfx.play('pickup'); this.toast(`Pulse rounds +${k.n}`, 1.8); this.persist();
  },
  takePickup(k) {
    const S = this.save;
    S.taken[k.id] = true; Sfx.play('pickup'); this.burst(T2P(k.x), T2P(k.y), 16, '#5ff2d6', 140, 2, .6);
    Story.onPickup(k);
    if (k.kind === 'weapon') {
      S.owned.push(k.w);
      if (!S.slots[1]) { S.slots[1] = k.w; this.toast(`${WEAPONS[k.w].name} equipped in your second slot — press X to swap`, 4); }
      else this.toast(`${WEAPONS[k.w].name} stored — change loadout at a Resonance Station`, 4);
      this.toast(WEAPONS[k.w].blurb, 5);
    } else if (k.kind === 'injector') { S.maxInj++; S.inj++; this.toast(`Medical injector found — you now carry ${S.maxInj}`, 3.5); }
    else if (k.kind === 'drum') { S.ammoBonus = (S.ammoBonus || 0) + 8; S.ammo += 8; this.toast('Pulse ammunition drum — rounds you can carry +8', 3.5); }
    else if (k.kind === 'vigor') { S.vigor = (S.vigor || 0) + 1; this.player.hp += PLAYER.vigorHp; this.toast(`Vigor graft — maximum health +${PLAYER.vigorHp}`, 3.5); }
    this.persist();
  },
  rest(st) {
    const S = this.save, p = this.player, first = !S.stations[st.id];
    S.stations[st.id] = true; S.station = st.id;
    p.hp = p.maxHp; p.st = p.maxSt; S.inj = S.maxInj; S.ammo = Math.max(S.ammo, this.ammoMax()); this.hazards = [];
    this.respawnEnemies(regionAt(st.x, st.y)); Sfx.play('station'); this.ring(T2P(st.x), T2P(st.y), 120, '#5ff2d6');
    if (first) this.toast('Resonance Station attuned — you’ll return here if you fall', 3);
    this.persist(); UI.station(st);
  },
  travel(st) {
    const p = this.player; p.x = T2P(st.x); p.y = T2P(st.y) + 40; p.vx = p.vy = 0; this.save.station = st.id;
    this.cam.x = p.x; this.cam.y = p.y; this.persist(); // the rest before travelling already respawned the world
  },

  // ── death and the boss
  onDeath() {
    const S = this.save, p = this.player;
    S.deaths++; Sfx.play('death'); this.slowT = 1; this.dying = true; this.deathT = 0;
    this.lostXp = Math.floor(S.xp / 3); S.xp -= this.lostXp; // dying costs a third of your unspent experience, for good
    Story.onDeath();
  },
  respawn() {
    const S = this.save, st = STATIONS.find(s => s.id === S.station) || STATIONS[0], p = new Player(T2P(st.x), T2P(st.y) + 40);
    p.res = 0; this.player = p; S.inj = S.maxInj; S.ammo = Math.max(S.ammo, this.ammoMax()); this.hazards = [];
    this.bossSealed = false; this.bossActive = false; this.dying = false;
    this.respawnEnemies(); this.cam.x = p.x; this.cam.y = p.y; this.hpTrail = p.hp; this.persist(); Story.onRespawn(); VStory.onRespawn();
    if (this.lostXp) this.toast(`You lost ${this.lostXp.toLocaleString()} experience`, 3);
  },
  startBoss() {
    this.bossActive = true; this.bossSealed = true; this.boss.wake();
    if (this.boss.type === 'gardener') { this.banner = { t: 0, title: 'The Gardener', sub: 'Thornwell’s name for it — Region 2' }; return; }
    this.banner = { t: 0, title: 'The Excavator', sub: 'Autonomous mining rig — Region 1' }; Story.onBoss(1);
  },
  onGardenerDead() {
    const S = this.save; S.gardenerDead = true; S.xp += this.boss.d.xp; S.sp = (S.sp || 0) + 1;
    this.bossSealed = false; this.bossActive = false; World.clearTemp();
    this.banner = { t: 0, title: 'The Gardener falls', sub: 'Acquired: the second map fragment · 4000 experience · skill point earned' }; this.perkPending = 2.4;
    this.persist(); // Vance's ending follows from VStory.update, so a reload can't lose it
  },
  onBossDead() {
    const S = this.save; S.bossDead = true; S.core = true; S.xp += this.boss.d.xp;
    this.bossSealed = false; this.bossActive = false;
    S.sp = (S.sp || 0) + 1;
    this.banner = { t: 0, title: 'Excavator silenced', sub: 'Acquired: Excavator Core · 3000 experience · skill point earned' }; this.perkPending = 2;
    this.persist();
  },

  // ── simulation
  update(rdt) {
    Input.tick();
    if (Intro.on) { Intro.update(rdt); Music.update(this); return; } // the opening cutscene
    if (this.fadeIn > 0) this.fadeIn = Math.max(0, this.fadeIn - rdt * .8);
    if (Story.cut) { this.time += rdt; Story.updCut(rdt); Music.update(this); return; } // the tunnel bomb: a short cutscene
    if (Story.scene) { // a last-cam replay: the world holds still and the camera watches the hologram
      this.time += rdt; Story.updScene(rdt); const sc = Story.scene;
      if (sc) { const k = 1 - Math.exp(-4 * rdt); this.cam.x = lerp(this.cam.x, T2P(sc.D.cam[0]), k); this.cam.y = lerp(this.cam.y, T2P(sc.D.cam[1]), k); }
      for (const t of this.toasts) t.t += rdt; this.toasts = this.toasts.filter(t => t.t < t.dur);
      Music.update(this); return;
    }
    if (this.hudTip && !this.dying) { // a new part of the HUD: the game holds still until you've read it
      const T = this.hudTip; T.t += rdt; Input.tick();
      if (T.t > .5 && (Input.take('light') || Input.take('interact') || Input.take('dodge'))) { this.hudTip = null; Input.clear(); }
      Music.update(this); return;
    }
    Story.updRadio(rdt);
    if (this.slowT > 0) this.slowT -= rdt;
    let dt = rdt * (this.slowT > 0 ? .35 : 1);
    if (this.hitstop > 0) { if (Input.peek('dodge', .05)) this.hitstop = 0; else { this.hitstop -= rdt; dt = 0; } }
    this.time += dt; this.save.playTime += rdt;
    const p = this.player;
    this.mouseW.x = (Input.mouse.x - this.cw / 2) / this.scale + this.cam.x;
    this.mouseW.y = (Input.mouse.y - this.ch / 2) / this.scale + this.cam.y;
    this.hover = this.dying ? null : this.hoverUse(); this.cv.style.cursor = this.hover ? 'pointer' : 'crosshair';
    this.clickUse();
    if (this.dying) { this.deathT += rdt; if (this.deathT > 2.8) this.respawn(); }
    // the skill tree waits until the talking is done
    if (this.perkPending > 0 && !this.dying && !Story.busy()) { this.perkPending -= rdt; if (this.perkPending <= 0) UI.skillTree(); }
    else if (this.endPending && this.perkPending <= 0 && !this.dying) { const r = this.endPending; this.endPending = null; UI.end(r); }
    if (dt > 0) {
      p.update(dt); this.updSwing(dt); this.regen(dt); World.tickTemp(this.time);
      for (const e of this.enemies) if (e.d.boss || e.state !== 'idle' || (Math.abs(e.x - p.x) < 1200 && Math.abs(e.y - p.y) < 900)) e.update(dt);
      this.enemies = this.enemies.filter(e => !e.dead || e.d.boss || e.deadT < 1.3);
      this.separate();
      this.updProjs(dt); this.updWaves(dt);
      if (this.decoy && (this.decoy.t -= dt) <= 0) this.decoy = null;
      for (const ec of this.echoes) { // Echo Strike: the counter lands again
        ec.t -= dt;
        if (ec.t <= 0 && !ec.done) { ec.done = true; if (!ec.e.dead) { ec.e.takeHit(ec.hit); this.num(ec.e.x, ec.e.y - ec.e.r - 40, 'Echo', '#7ff7e4'); this.ring(ec.e.x, ec.e.y, ec.e.r + 14, '#7ff7e4'); Sfx.play('core'); } }
      }
      this.echoes = this.echoes.filter(ec => ec.t > -.2);
      this.triggers(); Story.update(dt); VStory.update(dt); this.checkReveals(dt);
      if ((this.revealT -= dt) <= 0) { this.revealT = .2; this.reveal(p.x, p.y); }
    }
    for (const q of this.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-4 * dt); q.vy *= Math.exp(-4 * dt); q.life -= dt; }
    this.parts = this.parts.filter(q => q.life > 0);
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < .45);
    if (this.lastHit) this.lastHit.t -= rdt;
    for (const n of this.nums) { n.t += rdt; n.y -= rdt * 30; } this.nums = this.nums.filter(n => n.t < .9);
    for (const gh of this.ghosts) gh.t += rdt; this.ghosts = this.ghosts.filter(gh => gh.t < .25);
    for (const t of this.toasts) t.t += rdt; this.toasts = this.toasts.filter(t => t.t < t.dur);
    if (this.banner) { this.banner.t += rdt; if (this.banner.t > 3.4) this.banner = null; }
    Music.update(this);
    this.hpTrail = this.hpTrail > p.hp ? Math.max(p.hp, this.hpTrail - rdt * 40) : p.hp;
    // camera
    const lead = p.state === 'dead' ? 0 : 36, tx = p.x + Math.cos(p.aim) * lead, ty = p.y + Math.sin(p.aim) * lead, k = 1 - Math.exp(-10 * rdt);
    let fx = tx, fy = ty; if (this.bossActive && this.boss && !this.boss.dead) { fx = lerp(tx, this.boss.x, .25); fy = lerp(ty, this.boss.y, .25); }
    this.cam.x = lerp(this.cam.x, fx, k); this.cam.y = lerp(this.cam.y, fy, k);
    this.shakeV *= Math.exp(-9 * rdt);
  },
  separate() {
    const p = this.player, list = [p, ...this.enemies.filter(e => !e.dead && !e.dormant && Math.abs(e.x - p.x) < 900 && Math.abs(e.y - p.y) < 700)];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (a === p && (p.state === 'dodge' || p.state === 'finisher') && b.r < 24) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01, o = a.r + b.r - d; if (o <= 0) continue;
      const ma = a.d && a.d.boss ? 1e6 : a.r * a.r, mb = b.d && b.d.boss ? 1e6 : b.r * b.r, wa = mb / (ma + mb), wb = ma / (ma + mb);
      a.x -= dx / d * o * wa; a.y -= dy / d * o * wa; b.x += dx / d * o * wb; b.y += dy / d * o * wb;
      World.collide(a); World.collide(b);
    }
  },
  updProjs(dt) {
    const p = this.player;
    for (const pr of this.projs) {
      pr.x += pr.vx * dt; pr.y += pr.vy * dt; pr.life -= dt;
      if (World.solidPx(pr.x, pr.y)) { pr.life = 0; this.burst(pr.x, pr.y, 5, pr.col, 120, 2, .3); continue; }
      if (pr.owner === 'p') {
        for (const e of this.enemies) {
          if (e.dead || e.dormant || (pr.hitSet && pr.hitSet.has(e)) || Math.hypot(e.x - pr.x, e.y - pr.y) > e.r + pr.r) continue;
          const h = { dmg: pr.dmg, stg: pr.stg + (pr.stgPct || 0) * e.d.poise, ranged: !pr.melee, pen: pr.pen ?? .2, from: { x: pr.x - pr.vx * .05, y: pr.y - pr.vy * .05 } };
          e.takeHit(h);
          if (pr.bullet && this.perk('mark') && !e.dead) e.markT = 6;
          if (pr.bullet && h.interrupted && this.perk('ricochet')) this.ricochet(pr, e);
          if (pr.hitSet) { pr.hitSet.add(e); continue; } // piercing: keep going
          pr.life = 0; break;
        }
      } else if (this.decoy && Math.hypot(this.decoy.x - pr.x, this.decoy.y - pr.y) < this.decoy.r + pr.r) { pr.life = 0; this.popDecoy(); }
      else if (Math.hypot(p.x - pr.x, p.y - pr.y) < p.r + pr.r) {
        const r = this.hitPlayer(pr, { dmg: pr.dmg, red: pr.red, kb: 160, owner: pr.src, proj: pr, from: pr });
        if (r !== 'dodged') { pr.life = 0; this.burst(pr.x, pr.y, 6, pr.col, 120, 2, .3); }
      }
    }
    this.projs = this.projs.filter(pr => pr.life > 0);
  },
  // Ricochet: an interrupting shot refunds its round and jumps to the nearest other enemy in sight
  ricochet(pr, from) {
    const S = this.save; S.ammo = Math.min(this.ammoMax(), S.ammo + 1);
    let best = null, bd = 420;
    for (const e of this.enemies) { if (e === from || e.dead || e.dormant || (pr.hitSet && pr.hitSet.has(e))) continue; const d = dist(from, e); if (d < bd && World.los(from.x, from.y, e.x, e.y)) { bd = d; best = e; } }
    this.num(from.x, from.y - from.r - 40, 'Ricochet', '#8ff7ff');
    if (!best) return;
    const a = angTo(from, best), sp = Math.hypot(pr.vx, pr.vy), o = from.r + 6;
    this.projs.push(Object.assign({}, pr, { x: from.x + Math.cos(a) * o, y: from.y + Math.sin(a) * o, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: .6, hitSet: new Set([from, ...(pr.hitSet || [])]) }));
  },
  updWaves(dt) {
    const p = this.player;
    for (const w of this.waves) {
      w.r += w.speed * dt;
      if (w.owner === 'p') { for (const e of this.enemies) if (!e.dead && !e.dormant && !w.hitSet.has(e) && Math.abs(dist(w, e) - w.r) < w.thick + e.r && World.los(w.x, w.y, e.x, e.y)) { w.hitSet.add(e); e.takeHit({ dmg: w.dmg, stg: w.stg + (w.stgPct || 0) * e.d.poise, kinetic: true, pen: .5, from: w }); } continue; }
      const d = dist(w, p);
      if (!w.hit && Math.abs(d - w.r) < w.thick + p.r * .5 && !(w.gaps && this.inGap(angTo(w, p), w.gaps, -Math.atan2(p.r * .6, Math.max(d, 1)))) && World.los(w.x, w.y, p.x, p.y)) { // walls stop rings
        w.hit = true;
        if (w.dmg > 0) this.hitPlayer(w, { dmg: w.dmg, red: true, kb: 300, from: w });
        else { const a = angTo(w, p); p.vx += Math.cos(a) * 380; p.vy += Math.sin(a) * 380; }
      } else if (w.gaps && !w.hit && w.dmg > 0 && !w.nm && Math.abs(d - w.r) < w.thick && World.los(w.x, w.y, p.x, p.y)) {
        w.nm = true; this.nearMiss();
        if (this.perk('undertow') && this.time - (p.lastDodge ?? -9) < .6) { // dodged through the gap: answer with a ring of your own
          this.waves.push({ owner: 'p', x: p.x, y: p.y, r: 20, max: 230, speed: 480, thick: 18, dmg: 18, stg: 10, stgPct: .25, hitSet: new Set(), col: '#7ff7e4' });
          this.num(p.x, p.y - 44, 'Undertow', '#7ff7e4'); Sfx.play('discharge'); this.shake(6);
        }
      }
    }
    this.waves = this.waves.filter(w => w.r < w.max);
    for (const h of this.hazards) {
      h.t += dt;
      if (h.t >= h.delay && !h.done) {
        h.done = true; const d = Math.hypot(p.x - h.x, p.y - h.y);
        if (d <= h.r + p.r * .4) this.hitPlayer(h, { dmg: h.dmg, kb: 240, from: h }); else if (d <= h.r + 50) this.nearMiss();
        this.burst(h.x, h.y, 14, h.root ? '#7fb05a' : '#8a6a50', 200, 4, .6); if (d < 600) { this.shake(4); Sfx.play('hit'); }
      }
    }
    this.hazards = this.hazards.filter(h => h.t < h.delay + .15);
  },
  triggers() {
    const p = this.player, S = this.save;
    if (p.state === 'dead') return;
    // ammunition caches
    for (const k of PICKUPS) if (k.kind === 'ammo' && !S.taken[k.id] && Math.hypot(p.x - T2P(k.x), p.y - T2P(k.y)) < 30) {
      if (S.ammo >= this.ammoMax()) { this.toast('Pulse rounds full — the cache will keep', 1.6); continue; } // don't waste it
      S.taken[k.id] = true; S.ammo = Math.min(this.ammoMax(), S.ammo + k.n); Sfx.play('pickup'); this.toast(`Pulse rounds +${k.n}`, 1.8); this.persist(); }
    // regions
    const tx = p.x / TILE, ty = p.y / TILE, reg = REGIONS.find(r => tx >= r.x0 && tx < r.x1 && ty >= r.y0 && ty < r.y1);
    if (reg && reg !== this.region) { this.region = reg; if (!this.bossActive) this.banner = { t: 0, title: reg.name, sub: reg.realm || 'The Frontier' }; Story.onRegion(reg.name); }
    this.dark = lerp(this.dark, reg ? reg.dark : 0, .03);
    // area gates: open for good once every enemy from that area is dead
    for (const m of this.pendingMinis.slice()) { // a guardian arrives once the rest of its area is dead
      const reg = (regionAt(m.x, m.y) || {}).name;
      if (this.enemies.some(e => !e.dead && !e.d.mini && e.region === reg)) continue;
      const sc = Object.keys(SCENES).find(id => SCENES[id].region === reg); // first, the flashback of how this guardian got Vance's crew
      if (sc && !Story.seen()[sc]) { Story.playScene(sc); if (Story.scene) return; } // the guardian arrives once it ends
      this.spawnMini(m);
    }
    this.gateLeft = {};
    for (const gt of AREA_GATES) {
      if (S.cleared[gt.region]) continue;
      const left = this.enemies.filter(e => !e.dead && e.region === gt.region).length + this.pendingMinis.filter(m => (regionAt(m.x, m.y) || {}).name === gt.region).length;
      this.gateLeft[gt.region] = left;
      if (left === 0) {
        S.cleared[gt.region] = true; this.persist(); Sfx.play('station'); this.shake(6);
        this.toast(`${gt.region} cleared — the way ${gt.label} is open`, 3.5);
        for (const i of World.gateTiles[AREA_GATES.indexOf(gt)]) this.burst(T2P(i % World.W), T2P(Math.floor(i / World.W)), 6, '#ffb26b', 160, 3, .7);
      }
    }
    // boss arena
    if (this.boss && !this.bossActive && !S.bossDead && tx > 118.5 && Math.hypot(tx - 130, ty - 64) < 11) this.startBoss();
    if (this.boss && this.boss.type === 'gardener' && !this.bossActive && !this.uiOpen && ty > 64.5 && Math.hypot(tx - GLADE.x - .5, ty - GLADE.y - .5) < GLADE.r - 1.5) VStory.enterGlade();
    // mud: a one-time hint
    if (World.mudAt(p.x, p.y)) this.toastOnce('mud', 'Mud — your dodges are shorter here');
  },

  // ── rendering
  render() {
    if (Intro.on) { Intro.draw(this.g); return; }
    const c = this.cv, g = this.g, k = this.dpr * this.scale, p = this.player;
    const sh = this.uiOpen || Story.scene ? 0 : this.shakeV, sx = (Math.random() - .5) * sh * 2, sy = (Math.random() - .5) * sh * 2, cx = this.cam.x + sx, cy = this.cam.y + sy;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1c1412'; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(k, 0, 0, k, c.width / 2 - cx * k, c.height / 2 - cy * k);
    const vw = this.cw / this.scale, vh = this.ch / this.scale, x0 = cx - vw / 2, y0 = cy - vh / 2;
    const vis = (o, m = 80) => o.x > x0 - m && o.x < x0 + vw + m && o.y > y0 - m && o.y < y0 + vh + m;
    World.draw(g, x0, y0, vw, vh);
    for (const d of this.decals) if (vis(d)) { g.fillStyle = d.col; g.globalAlpha = .28; g.beginPath(); g.ellipse(d.x, d.y, d.r, d.r * .6, d.rot, 0, TAU); g.fill(); g.globalAlpha = 1; }
    this.drawGates(g);
    this.drawSigns(g, vis);
    this.drawProps(g, vis);
    for (const e of this.enemies) if (vis(e, 300)) e.drawTele(g);
    for (const h of this.hazards) {
      if (h.t < 0) continue; const k = clamp(h.t / h.delay, 0, 1);
      g.fillStyle = `rgba(255,74,61,${.08 + .22 * k})`; g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,74,61,.18)'; g.beginPath(); g.arc(h.x, h.y, h.r * k, 0, TAU); g.fill();
      g.strokeStyle = `rgba(255,74,61,${.4 + .5 * k})`; g.lineWidth = 2; g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke();
      if (h.root) { if (k > .6) { g.strokeStyle = '#5f8f4a'; g.lineWidth = 4; g.lineCap = 'round'; const u = (k - .6) / .4; for (let j = 0; j < 5; j++) { const a = j / 5 * TAU + h.x; g.beginPath(); g.moveTo(h.x + Math.cos(a) * h.r * .7, h.y + Math.sin(a) * h.r * .7); g.lineTo(h.x + Math.cos(a) * h.r * .7 * (1 - u), h.y + Math.sin(a) * h.r * .7 * (1 - u) - 18 * u); g.stroke(); } g.lineCap = 'butt'; } } // roots rise
      else if (k > .55) { const fy = (1 - k) * 260; g.fillStyle = '#6e5246'; g.beginPath(); g.ellipse(h.x, h.y - fy, 12, 10, 0, 0, TAU); g.fill(); }
    }
    for (const r of this.rings) { g.strokeStyle = r.col; g.globalAlpha = 1 - r.t / .45; g.lineWidth = 3; g.beginPath(); g.arc(r.x, r.y, r.r * (.6 + r.t / .45 * .5), 0, TAU); g.stroke(); g.globalAlpha = 1; }
    if (this.decoy) { const d = this.decoy; g.save(); g.globalAlpha = .35 + .3 * Math.min(1, d.t * 2); g.strokeStyle = '#7ff7e4'; g.lineWidth = 2; g.fillStyle = 'rgba(127,247,228,.35)'; g.beginPath(); g.arc(d.x, d.y, 13, 0, TAU); g.fill(); g.stroke(); g.restore(); }
    for (const ec of this.echoes) { // the echo's thrust
      const a = ec.t > 0 ? .5 : .5 * (1 + ec.t / .2); g.save(); g.globalAlpha = clamp(a, 0, 1); g.translate(ec.x, ec.y); g.rotate(ec.face);
      g.fillStyle = 'rgba(127,247,228,.5)'; g.beginPath(); g.arc(0, 0, 12, 0, TAU); g.fill();
      Player.prototype.drawWeapon(g, WEAPONS[ec.w], { ext: ec.t > 0 ? -7 : clamp(ec.reach - Player.BLADE[ec.w], 6, 28) }, true); g.restore();
    }
    for (const gh of this.ghosts) { g.fillStyle = `rgba(127,247,228,${.35 * (1 - gh.t / .25)})`; g.beginPath(); g.arc(gh.x, gh.y, 12, 0, TAU); g.fill(); }
    const ents = this.enemies.filter(e => vis(e, 120)); ents.push(p); ents.sort((a, b) => a.y - b.y);
    for (const e of ents) { if (e === p && this.dying && this.deathT > .6) continue; if (Story.scene && e !== p) g.globalAlpha = .3; e.draw(g); g.globalAlpha = 1; } // real enemies fade while a replay plays
    this.drawSwing(g); this.drawTether(g);
    for (const pr of this.projs) if (vis(pr) && pr.slash) { // Arc Thrust crescent
      g.save(); g.translate(pr.x, pr.y); g.rotate(Math.atan2(pr.vy, pr.vx)); g.globalAlpha = clamp(pr.life / .2, 0, 1);
      g.strokeStyle = pr.col; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.arc(-8, 0, 18, -1.1, 1.1); g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(-8, 0, 18, -.8, .8); g.stroke(); g.restore();
    }
    for (const pr of this.projs) if (vis(pr) && !pr.slash) { g.strokeStyle = pr.col; g.globalAlpha = .5; g.lineWidth = pr.r; g.beginPath(); g.moveTo(pr.x, pr.y); g.lineTo(pr.x - pr.vx * .03, pr.y - pr.vy * .03); g.stroke(); g.globalAlpha = 1; g.fillStyle = pr.col; g.beginPath(); g.arc(pr.x, pr.y, pr.r, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(pr.x, pr.y, pr.r * .45, 0, TAU); g.fill(); }
    for (const q of this.parts) { g.globalAlpha = clamp(q.life / q.max, 0, 1); g.fillStyle = q.col; g.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s); } g.globalAlpha = 1;
    for (const e of this.enemies) if (vis(e, 120)) e.drawOver(g);
    if (p.lock) { const e = p.lock, r = e.r + 10, a = this.time * 2; g.strokeStyle = '#7ff7e4'; g.lineWidth = 2; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(e.x, e.y, r, a + i * TAU / 4, a + i * TAU / 4 + .7); g.stroke(); } }
    g.textAlign = 'center';
    for (const n of this.nums) { g.globalAlpha = 1 - n.t / .9; g.font = `700 ${n.txt.length > 4 ? 13 : 15}px "Chakra Petch",sans-serif`; g.fillStyle = 'rgba(0,0,0,.6)'; g.fillText(n.txt, n.x + 1, n.y + 1); g.fillStyle = n.col; g.fillText(n.txt, n.x, n.y); } g.globalAlpha = 1;
    this.drawDark(g, cx, cy, k);
    // above the darkness: anything that can hurt you stays readable, even in the Deep Bore
    g.setTransform(k, 0, 0, k, c.width / 2 - cx * k, c.height / 2 - cy * k);
    for (const w of this.waves) {
      g.strokeStyle = w.col; g.globalAlpha = .75; g.lineWidth = w.thick;
      if (!w.gaps) { g.beginPath(); g.arc(w.x, w.y, w.r, 0, TAU); g.stroke(); }
      else { const gs = w.gaps.slice().sort((a, b) => a - b); gs.forEach((a, i) => { const b = gs[(i + 1) % gs.length] + (i === gs.length - 1 ? TAU : 0); g.beginPath(); g.arc(w.x, w.y, w.r, a + this.GAP_W / 2, b - this.GAP_W / 2); g.stroke(); }); }
      g.globalAlpha = 1;
    }
    for (const h of this.hazards) if (h.t >= 0) { g.strokeStyle = `rgba(255,90,74,${.5 + .5 * clamp(h.t / h.delay, 0, 1)})`; g.lineWidth = 2.5; g.beginPath(); g.arc(h.x, h.y, h.r, 0, TAU); g.stroke(); }
    for (const e of this.enemies) if (vis(e, 300)) e.drawTeleTop(g);
    if (this.decoy) { const d = this.decoy; g.strokeStyle = '#7ff7e4'; g.lineWidth = 1.5; g.beginPath(); g.arc(d.x, d.y, 13, 0, TAU); g.stroke(); }
    this.drawLastHit(g);
    Story.drawScene(cx, cy, k); // a last-cam hologram, if one is playing
    // vignette
    g.setTransform(1, 0, 0, 1, 0, 0);
    const vg = g.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * .35, c.width / 2, c.height / 2, Math.max(c.width, c.height) * .75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,5,4,.55)'); g.fillStyle = vg; g.fillRect(0, 0, c.width, c.height);
    HUD.draw(g);
    if (this.fadeIn > 0) { g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgba(0,0,0,${this.fadeIn})`; g.fillRect(0, 0, c.width, c.height); } // out of the opening cutscene
  },
  drawTether(g) { // the whip, taut between you and what you're swinging
    const s = this.swing; if (!s) return; const p = this.player, e = s.e, mx = (p.x + e.x) / 2, my = (p.y + e.y) / 2, sag = clamp(-s.w * 3, -26, 26);
    const nx = -(e.y - p.y) / (s.len || 1), ny = (e.x - p.x) / (s.len || 1);
    g.strokeStyle = s.v >= WHIP_SWING.minV ? '#d8ffb0' : '#a8e07a'; g.lineWidth = s.v >= WHIP_SWING.minV ? 3.5 : 2.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(p.x, p.y); g.quadraticCurveTo(mx + nx * sag, my + ny * sag, e.x, e.y); g.stroke(); g.lineCap = 'butt';
    if (s.v >= WHIP_SWING.minV) { g.strokeStyle = 'rgba(216,255,176,.35)'; g.lineWidth = 6; g.beginPath(); g.arc(e.x, e.y, e.r + 6, 0, TAU); g.stroke(); } // fast enough to smash
  },
  drawSwing(g) {
    const p = this.player, a = p.atk; if (p.state !== 'attack' || !a) return;
    const W = p.weapon, T = p.t; if (T < a.w || T > a.w + a.a + .08) return;
    const k = clamp((T - a.w) / a.a, 0, 1), al = T > a.w + a.a ? .4 * (1 - (T - a.w - a.a) / .08) : .45;
    g.save(); g.globalAlpha = al; g.fillStyle = W.col; g.strokeStyle = W.col;
    if (a.aoe) { // impact: a crisp ring spreading from where the blow lands, not a flat disc over everything
      const ox = p.x + Math.cos(p.face) * (a.offset || 0), oy = p.y + Math.sin(p.face) * (a.offset || 0), R = a.radius * (.55 + .45 * k);
      g.globalAlpha = al * .25; g.beginPath(); g.arc(ox, oy, R, 0, TAU); g.fill();
      g.globalAlpha = al * 1.6; g.lineWidth = 4; g.beginPath(); g.arc(ox, oy, R, 0, TAU); g.stroke();
    } else { // thrust: a thin streak on the weapon's own line, ending at the point it reaches
      const L = a.reach * Math.min(1, .45 + k), wd = 3.5 + a.width * .08;
      g.translate(p.x, p.y); g.rotate(p.face);
      const gr = g.createLinearGradient(8, 0, L, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, W.col); g.fillStyle = gr;
      g.beginPath(); g.moveTo(8, -wd * .3); g.lineTo(L - 6, -wd); g.lineTo(L + 4, 0); g.lineTo(L - 6, wd); g.lineTo(8, wd * .3); g.closePath(); g.fill();
      if (k < .5) { g.globalAlpha = al * 1.8 * (1 - k * 2); g.fillStyle = '#fff'; g.beginPath(); g.arc(L, 0, 4 + 4 * k, 0, TAU); g.fill(); }
    }
    g.restore();
  },
  drawGates(g) {
    const S = this.save;
    AREA_GATES.forEach((gt, k) => {
      if (S.cleared[gt.region]) return;
      const tiles = World.gateTiles[k]; let sx = 0, sy = 0;
      for (const i of tiles) {
        const x = (i % World.W) * TILE, y = Math.floor(i / World.W) * TILE; sx += x; sy += y;
        g.fillStyle = `rgba(255,150,60,${.32 + .1 * Math.sin(this.time * 4 + x * .05)})`; g.fillRect(x, y, TILE, TILE);
        g.fillStyle = 'rgba(255,220,170,.5)'; for (let j = 0; j < 3; j++) g.fillRect(x + ((this.time * 30 + j * 11 + y) % TILE), y, 2, TILE);
      }
      const n = (this.gateLeft || {})[gt.region];
      if (tiles.length && n != null) {
        const cx = sx / tiles.length + TILE / 2, cy = sy / tiles.length + TILE / 2, txt = `${n} ${n === 1 ? 'enemy' : 'enemies'} left`;
        g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center'; const w = g.measureText(txt).width + 16;
        g.fillStyle = 'rgba(28,20,18,.85)'; g.fillRect(cx - w / 2, cy - 12, w, 24); g.fillStyle = '#ffb26b'; g.fillText(txt, cx, cy + 5);
      }
    });
    if (!S.bossDead) for (const i of World.gate) {
      const x = (i % World.W) * TILE, y = Math.floor(i / World.W) * TILE;
      const a = this.bossSealed ? .6 : .22 + .08 * Math.sin(this.time * 3 + y * .1);
      g.fillStyle = this.bossSealed ? `rgba(255,120,60,${a})` : `rgba(230,220,200,${a})`; g.fillRect(x, y, TILE, TILE);
      for (let k = 0; k < 3; k++) { g.fillStyle = `rgba(255,255,255,${.08 + .06 * Math.sin(this.time * 2 + k + y)})`; g.fillRect(x + ((this.time * 20 + k * 11 + y) % TILE), y, 2, TILE); }
    }
    if (!S.bossDead) for (const i of World.exit) {
      const x = (i % World.W) * TILE, y = Math.floor(i / World.W) * TILE;
      g.fillStyle = '#4a525a'; g.fillRect(x, y, TILE, TILE); g.fillStyle = '#d8842f';
      for (let k = 0; k < TILE; k += 12) g.fillRect(x, y + k, TILE, 5);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x + TILE - 3, y, 3, TILE);
    }
  },
  drawSigns(g, vis) {
    g.textAlign = 'center'; g.font = '600 13px "Chakra Petch",sans-serif';
    for (const s of SIGNS) { const x = T2P(s.x), y = T2P(s.y); if (!vis({ x, y }, 300)) continue; const w = g.measureText(s.t).width + 18; g.fillStyle = 'rgba(28,20,18,.55)'; g.fillRect(x - w / 2, y - 12, w, 22); g.fillStyle = 'rgba(255,238,210,.85)'; g.fillText(s.t, x, y + 4); }
  },
  drawProps(g, vis) {
    const S = this.save, t = this.time, p = this.player;
    // crash pod
    const px = T2P(11), py = T2P(73);
    if (vis({ x: px, y: py }, 200)) {
      g.fillStyle = 'rgba(20,12,10,.4)'; g.beginPath(); g.ellipse(px + 30, py + 10, 90, 40, .3, 0, TAU); g.fill();
      g.save(); g.translate(px, py); g.rotate(-.4);
      g.fillStyle = '#c9c2b4'; g.beginPath(); g.roundRect(-34, -20, 68, 40, 18); g.fill();
      g.fillStyle = '#8a8478'; g.fillRect(-34, -4, 68, 8); g.fillStyle = '#21a594'; g.fillRect(14, -12, 12, 24);
      g.fillStyle = '#3a302c'; g.beginPath(); g.moveTo(-10, -20); g.lineTo(4, -6); g.lineTo(-4, 4); g.lineTo(-18, -8); g.fill();
      g.restore();
      if (!this.uiOpen && Math.random() < .3) this.parts.push({ x: px + rand(-6, 6), y: py - 10, vx: rand(-8, 8), vy: -rand(20, 40), life: 1.8, max: 1.8, col: 'rgba(120,110,100,.5)', s: rand(4, 8) });
    }
    // lamps
    for (const l of World.lamps) if (vis(l)) {
      const gr = g.createRadialGradient(l.x, l.y, 2, l.x, l.y, 70); gr.addColorStop(0, 'rgba(255,190,110,.35)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
      g.fillStyle = gr; g.fillRect(l.x - 70, l.y - 70, 140, 140); g.fillStyle = '#3a302c'; g.fillRect(l.x - 2, l.y - 10, 4, 12); g.fillStyle = '#ffd9a0'; g.fillRect(l.x - 3, l.y - 14, 6, 5);
    }
    // stations
    for (const s of STATIONS) {
      const x = T2P(s.x), y = T2P(s.y); if (!vis({ x, y }, 120)) continue;
      const on = S.stations[s.id], cur = S.station === s.id, pulse = .5 + .5 * Math.sin(t * 2.5);
      g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x, y + 10, 22, 9, 0, 0, TAU); g.fill();
      if (on) { const gr = g.createRadialGradient(x, y - 10, 4, x, y - 10, 60); gr.addColorStop(0, `rgba(95,242,214,${.35 + .2 * pulse})`); gr.addColorStop(1, 'rgba(95,242,214,0)'); g.fillStyle = gr; g.fillRect(x - 60, y - 70, 120, 120); }
      g.fillStyle = '#3d3632'; g.beginPath(); g.moveTo(x - 12, y + 8); g.lineTo(x - 5, y - 26); g.lineTo(x + 5, y - 26); g.lineTo(x + 12, y + 8); g.fill();
      g.fillStyle = on ? '#5ff2d6' : '#6a6660'; g.fillRect(x - 2, y - 24, 4, 26);
      g.strokeStyle = on ? `rgba(127,247,228,${.6 + .4 * pulse})` : 'rgba(160,150,140,.6)'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(x, y - 34 + Math.sin(t * 2) * 3, 13, 5, 0, 0, TAU); g.stroke();
      if (cur) { g.fillStyle = '#c8fff4'; g.beginPath(); g.arc(x, y - 34 + Math.sin(t * 2) * 3, 3, 0, TAU); g.fill(); }
      if (this.hover && this.hover.s === s) this.itemGlow(g, x, y + 4, y - 14, '95,242,214', true, 0);
    }
    // pickups: every item floats above its shadow inside a pulsing halo in its own colour, brighter when you're in reach
    const hv = this.hover, nu = !this.engaged() && this.nearUse(p), pk = hv && hv.type === 'pickup' ? hv.k : nu && nu.type === 'pickup' ? nu.k : null; // the hovered item lights up, or the one F would take
    for (const k of PICKUPS) {
      if (S.taken[k.id]) continue;
      const x = T2P(k.x), gy = T2P(k.y); if (!vis({ x, y: gy })) continue;
      const fl = Math.sin(t * 2.6 + k.x * .7), y = gy - 12 + fl * 3; // hovering 9–15px up
      this.itemGlow(g, x, gy, y, this.itemCol(k), k === pk, fl);
      if (k.kind === 'ammo' || k.kind === 'drum') { g.fillStyle = '#4a525a'; g.fillRect(x - 10, y - 6, 20, 12); g.fillStyle = '#8ff7ff'; g.fillRect(x - 6, y - 2, 12, 4); }
      else if (k.kind === 'weapon') { g.save(); g.translate(x - 16, y); g.rotate(-.5); Player.prototype.drawWeapon(g, WEAPONS[k.w]); g.restore(); }
      else if (k.kind === 'coil') { g.fillStyle = '#4a525a'; g.fillRect(x - 9, y - 7, 18, 14); g.fillStyle = '#c87533'; for (let j = -6; j <= 6; j += 3) g.fillRect(x + j - 1, y - 5, 2, 10); g.fillStyle = '#ffd9a0'; g.fillRect(x - 9, y - 1, 18, 2); }
      else if (k.kind === 'vigor') { g.fillStyle = '#e1d6c1'; g.fillRect(x - 4, y - 10, 8, 18); g.fillStyle = '#e0503f'; g.fillRect(x - 4, y - 5, 8, 9); g.fillStyle = '#ffb3a8'; g.fillRect(x - 1, y - 8, 2, 14); }
      else { g.fillStyle = '#e1d6c1'; g.fillRect(x - 3, y - 10, 6, 18); g.fillStyle = '#5ff2d6'; g.fillRect(x - 3, y - 4, 6, 8); }
    }
    Story.draw(g, vis); VStory.draw(g, vis);
  },
  // ── item highlight: colour per kind
  itemCol(k) {
    return { drum: '143,247,255', weapon: '95,242,214', injector: '95,242,214', vigor: '255,110,95', ammo: '143,247,255', coil: '230,140,70' }[k.kind] || '255,255,255';
  },
  // shadow on the ground (gy), halo and ring around the item floating at y; hot = in reach
  itemGlow(g, x, gy, y, col, hot, fl) {
    g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.ellipse(x, gy + 6, 12 - fl * 2, 4.5 - fl * .8, 0, 0, TAU); g.fill();
    if (!hot) return; // the halo, beam and ring only show while the cursor is on it
    const pulse = .5 + .5 * Math.sin(this.time * 4 + x);
    g.save(); g.globalCompositeOperation = 'lighter'; // additive, so the glow shows on bright sand as well as in the dark
    const R = hot ? 46 : 36, gr = g.createRadialGradient(x, y, 2, x, y, R);
    gr.addColorStop(0, `rgba(${col},${(hot ? .75 : .45) + .15 * pulse})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2);
    const bh = hot ? 70 : 52, bg = g.createLinearGradient(0, gy, 0, gy - bh); // a short beam of light rising from the spot
    bg.addColorStop(0, `rgba(${col},${hot ? .5 : .32})`); bg.addColorStop(1, `rgba(${col},0)`); g.fillStyle = bg; g.fillRect(x - 5, gy - bh, 10, bh);
    g.restore();
    const rr = 17 + 3 * pulse; g.strokeStyle = `rgba(${col},${hot ? 1 : .75})`; g.lineWidth = hot ? 3 : 2;
    g.beginPath(); g.ellipse(x, gy + 6, rr, rr * .38, 0, 0, TAU); g.stroke(); // a ring on the ground marks the spot
    if (hot) { g.lineWidth = 2; g.beginPath(); g.arc(x, y, rr + 5, 0, TAU); g.stroke(); }
  },
  drawDark(g, cx, cy, k) {
    if (this.dark < .02) return;
    const c = this.cv, L = this.lc, lg = this.lg;
    if (L.width !== c.width || L.height !== c.height) { L.width = c.width; L.height = c.height; }
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, L.width, L.height);
    lg.fillStyle = `rgba(8,5,8,${this.dark})`; lg.fillRect(0, 0, L.width, L.height);
    lg.globalCompositeOperation = 'destination-out';
    const light = (x, y, r, i) => {
      const sx = (x - cx) * k + c.width / 2, sy = (y - cy) * k + c.height / 2, R = r * k;
      if (sx < -R || sy < -R || sx > c.width + R || sy > c.height + R) return;
      const gr = lg.createRadialGradient(sx, sy, 0, sx, sy, R); gr.addColorStop(0, `rgba(0,0,0,${i})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      lg.fillStyle = gr; lg.fillRect(sx - R, sy - R, R * 2, R * 2);
    };
    light(this.player.x, this.player.y, 270, 1);
    for (const l of World.lamps) light(l.x, l.y, 200, .9);
    for (const s of STATIONS) if (this.save.stations[s.id]) light(T2P(s.x), T2P(s.y), 200, .9);
    for (const pr of this.projs) light(pr.x, pr.y, 70, .7);
    for (const d of World.decor) if ((d.k === 'crystal' || d.k === 'glowcap') && Math.abs(d.x - cx) < 900 && Math.abs(d.y - cy) < 700) light(d.x, d.y, 60, .5);
    if (this.boss && !this.boss.dead && !this.boss.dormant) light(this.boss.x, this.boss.y, 200, .7);
    for (const it of PICKUPS) if (!this.save.taken[it.id]) light(T2P(it.x), T2P(it.y) - 10, 70, .75);
    light(T2P(RELAY.x), T2P(RELAY.y) - 10, 80, .7);
    if (Story.vance) light(Story.vance.x, Story.vance.y, 110, .85);
    lg.globalCompositeOperation = 'source-over';
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(L, 0, 0);
  }
});

// ── Heads-up display (screen space)
const HUD = {
  draw(g) {
    const Gm = G, u = Gm.us, W = Gm.cw / u, H = Gm.ch / u, p = Gm.player, S = Gm.save;
    g.setTransform(Gm.dpr * u, 0, 0, Gm.dpr * u, 0, 0);
    const F = (w, s) => `${w} ${s}px "Chakra Petch",sans-serif`;
    // vitals
    const bar = (x, y, w, h, f, col, back) => { g.fillStyle = 'rgba(12,8,7,.7)'; g.fillRect(x - 2, y - 2, w + 4, h + 4); if (back) { g.fillStyle = back[1]; g.fillRect(x, y, w * back[0], h); } g.fillStyle = col; g.fillRect(x, y, w * clamp(f, 0, 1), h);
      g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.5; g.strokeRect(x - 2.75, y - 2.75, w + 5.5, h + 5.5); }; // a white outline on every bar
    // three labelled bars, all the same height; health and stamina grow as you level them, Resonance is the base width
    const BX = 112, BH = 12, hw = p.maxHp * 2.4, sw = p.maxSt * 2.4, rw = 240, label = (t, y) => { g.font = F(700, 13); g.textAlign = 'left'; g.fillStyle = 'rgba(239,230,214,.85)'; g.fillText(t, 24, y + 11); };
    label('HP', 22); bar(BX, 22, hw, BH, p.hp / p.maxHp, '#d9483b', [Gm.hpTrail / p.maxHp, '#f3e2c8']);
    label('Stamina', 44); bar(BX, 44, sw, BH, p.st / p.maxSt, p.exhaust > 0 ? '#7d6a4a' : '#e8d48a');
    const ab = p.weapon.ability, abc = p.abCost();
    if ((S.hud || {}).res) {
      label('Resonance', 66); bar(BX, 66, rw, BH, p.res / 100, '#5ff2d6');
      g.fillStyle = '#fff'; g.fillRect(BX + rw * abc / 100 - .75, 63, 1.5, BH + 6); // the special's cost
      g.font = F(600, 13); g.textAlign = 'left'; g.fillStyle = p.res >= abc ? '#7ff7e4' : 'rgba(239,230,214,.6)';
      g.fillText(`F  ${ab.name}`, BX + rw + 14, 77);
    }
    if ((S.hud || {}).xp) { // experience toward the next level, spent at a Resonance Station
      const cost = levelCost(S.level), f = S.xp / cost;
      label('XP', 88); bar(BX, 88, rw, BH, f, f >= 1 ? '#ffd27a' : '#b89cff');
      g.font = F(600, 13); g.textAlign = 'left'; g.fillStyle = f >= 1 ? '#ffd27a' : 'rgba(239,230,214,.6)';
      g.fillText(f >= 1 ? `Level ${S.level} · level up at a station` : `Level ${S.level}`, BX + rw + 14, 99);
    }
    Story.leads().slice(0, 2).forEach(([t, d], i) => { g.textAlign = 'left'; g.font = F(700, 13); g.fillStyle = '#ffd27a'; g.fillText(t, 24, 136 + i * 34); g.font = F(500, 13); g.fillStyle = 'rgba(239,230,214,.75)'; g.fillText(d, 24, 152 + i * 34); });
    if (p.frenzyT > 0) { g.fillStyle = '#ff9a3c'; g.font = F(700, 13); g.fillText(`Frenzy ${p.frenzyT.toFixed(1)}s`, 24, 120); }
    // injectors, weapons and pistol, bottom left: each appears the first time it matters (G.checkReveals)
    const by = H - 28, HS = S.hud || {}, R = Gm.hudRect = {}; let cx = 26;
    if (HS.inj) {
      for (let i = 0; i < S.maxInj; i++) { const x = cx + i * 16; g.fillStyle = 'rgba(12,8,7,.7)'; g.fillRect(x - 2, by - 26, 12, 28); g.fillStyle = i < S.inj ? '#5ff2d6' : '#3a3330'; g.fillRect(x, by - 24, 8, 24); }
      g.textAlign = 'left'; g.font = F(600, 12); g.fillStyle = 'rgba(239,230,214,.7)'; g.fillText('Hold Space', cx + S.maxInj * 16 + 4, by - 6);
      R.inj = [cx - 8, by - 34, S.maxInj * 16 + 80, 46]; cx += S.maxInj * 16 + 88;
    }
    if (HS.weapon) {
      g.textAlign = 'left'; g.font = F(700, 20); g.fillStyle = '#efe6d6'; g.fillText(p.weapon.name, cx, by - 8);
      const other = S.slots[1 - S.active], ww = Math.max(150, g.measureText(p.weapon.name).width + 30); g.font = F(500, 13); g.fillStyle = 'rgba(239,230,214,.6)';
      g.fillText(other ? `X  ${WEAPONS[other].name}` : 'No second weapon', cx, by + 8);
      R.weapon = [cx - 10, by - 34, ww, 50]; cx += ww + 20;
    }
    if (HS.pistol) {
      g.textAlign = 'left'; g.font = F(700, 20); g.fillStyle = S.ammo ? '#8ff7ff' : '#ff6b5a'; g.fillText(`${S.ammo} / ${G.ammoMax()}`, cx, by - 8);
      g.font = F(500, 13); g.fillStyle = 'rgba(239,230,214,.6)'; g.fillText('E  Pulse Pistol', cx, by + 8);
      R.pistol = [cx - 10, by - 34, 130, 50];
    }
    if (HS.res) R.res = [16, 58, BX + 240 + 150, 28];
    if (HS.xp) R.xp = [16, 80, BX + 240 + 220, 28];
    g.textAlign = 'right'; g.font = F(500, 13);
    const rg = Gm.region && Gm.region.name, nl = Gm.gateLeft && rg ? Gm.gateLeft[rg] : null;
    if (nl) { g.textAlign = 'center'; g.font = F(600, 15); g.fillStyle = '#ffb26b'; g.fillText(`Clear the area to open the way on · ${nl} ${nl === 1 ? 'enemy' : 'enemies'} left`, W / 2, 30); }
    g.fillStyle = 'rgba(239,230,214,.45)'; g.fillText('M  map · Esc  controls', W - 24, H - 20);
    // boss bar
    let B = Gm.bossActive && Gm.boss && !Gm.boss.dead ? Gm.boss : null;
    if (!B) B = Gm.enemies.find(e => e.d.mini && !e.dead && e.state !== 'idle' && e.state !== 'return' && dist(e, p) < 900) || null;
    if (B) {
      const bw = Math.min(640, W - 80), bx = (W - bw) / 2, yy = H - 70;
      g.textAlign = 'left'; g.font = F(700, 18); g.fillStyle = '#efe6d6'; g.fillText(B.name || B.d.name, bx, yy - 10);
      bar(bx, yy, bw, 10, B.hp / B.maxHp, '#d9483b');
      for (const m of B.d.boss ? [.5, .25] : [B.d.phase2 ? B.d.phase2.at : .5]) { g.fillStyle = 'rgba(243,226,200,.8)'; g.fillRect(bx + bw * m, yy - 3, 2, 16); }
      bar(bx, yy + 16, bw, 3, B.stg / B.d.poise, B.state === 'broken' ? '#7ff7e4' : '#e8d48a');
    }
    // interaction prompt
    const it = !Gm.dying && !Story.scene && Gm.nearInteract();
    const fin = !Gm.dying && !Story.scene && Gm.finisherTarget(); // finishers are a click now; say so
    const hv = !Gm.dying && !Story.scene && !it && !fin && Gm.hover && !Gm.engaged() ? Gm.hover : null;
    const blk = !Gm.dying && !Story.scene && !it && !fin && !hv && Gm.engaged() && Gm.nearUse(p); // next to something you can't use mid-fight
    if (it || fin || hv || blk) { g.textAlign = 'center'; g.font = F(600, 16); const s = fin ? 'Click   Finisher' : hv ? `Click   ${hv.label}` : blk ? 'Not while enemies are hunting you' : `F or click   ${it.label}`, w = g.measureText(s).width + 28; g.fillStyle = 'rgba(20,14,12,.82)'; g.fillRect(W / 2 - w / 2, H - 150, w, 34); g.fillStyle = '#7ff7e4'; g.fillText(s, W / 2, H - 128); }
    // toasts
    g.textAlign = 'center'; g.font = F(500, 16);
    const ty0 = Gm.banner ? H * .17 + 62 : 92; // notifications sit under the area banner while it shows
    Gm.toasts.forEach((t, i) => { const a = Math.min(1, t.t * 4, (t.dur - t.t) * 2); g.globalAlpha = a; const w = Math.min(W - 40, g.measureText(t.msg).width + 30); g.fillStyle = 'rgba(20,14,12,.8)'; g.fillRect(W / 2 - w / 2, ty0 + i * 38, w, 30); g.fillStyle = '#efe6d6'; g.fillText(t.msg, W / 2, ty0 + 20 + i * 38, W - 60); });
    g.globalAlpha = 1;
    // region / boss banner
    if (Gm.banner) {
      const b = Gm.banner, a = Math.min(1, b.t * 2, (3.4 - b.t) * 1.5); g.globalAlpha = clamp(a, 0, 1);
      g.font = F(700, 40); g.fillStyle = '#f3e7d2'; g.fillText(b.title, W / 2, H * .17);
      g.fillStyle = '#c08a4e'; g.fillRect(W / 2 - 120, H * .17 + 14, 240, 2);
      g.font = F(500, 17); g.fillStyle = 'rgba(239,230,214,.8)'; g.fillText(b.sub, W / 2, H * .17 + 40); g.globalAlpha = 1;
    }
    // a newly revealed part of the HUD: a pulsing white outline and one line saying what it is
    const tip = Gm.hudTip, tr = tip && Gm.hudRect && Gm.hudRect[tip.key];
    if (tr && !Gm.dying) {
      const a = clamp(tip.t * 4, 0, 1), pulse = .6 + .4 * Math.sin(Gm.time * 6);
      g.save(); g.globalAlpha = a * .5; g.fillStyle = '#000'; // paused: dim everything but the part being introduced
      g.fillRect(0, 0, W, tr[1]); g.fillRect(0, tr[1] + tr[3], W, H - tr[1] - tr[3]); g.fillRect(0, tr[1], tr[0], tr[3]); g.fillRect(tr[0] + tr[2], tr[1], W - tr[0] - tr[2], tr[3]);
      g.globalAlpha = a; g.strokeStyle = `rgba(255,255,255,${pulse})`; g.lineWidth = 2.5; g.strokeRect(tr[0], tr[1], tr[2], tr[3]);
      g.font = F(600, 15); g.textAlign = 'left'; const tw = g.measureText(tip.text).width + 24, below = tr[1] < H / 2, ty = below ? tr[1] + tr[3] + 10 : tr[1] - 44;
      g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(tr[0], ty, tw, 32); g.fillStyle = '#1c1412'; g.fillText(tip.text, tr[0] + 12, ty + 21);
      g.font = F(500, 13); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText(tip.t > .5 ? 'Click, F or Space to continue' : '', tr[0], below ? ty + 52 : ty - 10); g.restore();
    }
    Story.drawHUD(g, W, H, F);
    // death
    if (Gm.dying) {
      const a = clamp(Gm.deathT / 1.2, 0, 1); g.fillStyle = `rgba(8,4,4,${a * .75})`; g.fillRect(0, 0, W, H);
      g.globalAlpha = a; g.font = F(700, 52); g.fillStyle = '#d9483b'; g.fillText('Signal lost', W / 2, H / 2);
      g.font = F(500, 17); g.fillStyle = 'rgba(239,230,214,.8)'; g.fillText('Your experience remains where you fell. Recover it before you fall again.', W / 2, H / 2 + 36, W - 40); g.globalAlpha = 1;
    }
  }
};

// ── DOM overlays: start, station, reader, pause, ending
const UI = {
  KEYS: [['WASD', 'Move'], ['Space', 'Dodge (a burst of speed; invulnerable for an instant at the start) · Hold, standing still: injector'], ['Click', 'Thrust combo · on a broken enemy: finisher · during or right after a dodge: dodge-strike'],
    ['E', 'Fire Pulse Pistol'], ['F', 'Use a station or pickup, otherwise weapon special'],
    ['X', 'Swap weapon'], ['Tab', 'Lock on / cycle'], ['M', 'Map'], ['Esc', 'Pause']],
  $(id) { return document.getElementById(id); },
  init() {
    const keys = this.KEYS.map(([k, v]) => `<div><kbd>${k}</kbd><span>${v}</span></div>`).join('');
    document.querySelectorAll('.keys').forEach(el => el.innerHTML = keys);
    const sv = G.loadSave();
    if (sv) { this.$('bCont').hidden = false; this.$('bNew').textContent = 'New game'; this.$('bNew').classList.remove('pri'); this.$('bCont').classList.add('pri'); }
    let armed = false;
    this.$('bNew').onclick = () => {
      if (sv && !armed) { armed = true; this.$('bNew').textContent = 'Click again to erase progress'; return; }
      Sfx.init(); Music.start(); G.wipe(); this.close(); G.start(null);
    };
    this.$('bCont').onclick = () => { Sfx.init(); Music.start(); this.close(); G.start(G.loadSave()); };
    const mv = this.$('musicVol'); mv.value = Music.vol; try { const v = parseFloat(localStorage.getItem('echoes-music-vol')); if (!isNaN(v)) mv.value = v; } catch (e) { }
    mv.oninput = () => Music.setVolume(parseFloat(mv.value));
    this.$('bResume').onclick = () => this.close();
    const ctl = from => { this.ctlFrom = from; this.open('controls'); };
    this.$('bCtl').onclick = () => ctl('pause'); this.$('bCtlS').onclick = () => ctl('start'); this.$('ctlX').onclick = () => { if (this.ctlFrom === 'start') { this.close(true); this.cur = 'start'; this.$('start').classList.add('show'); G.uiOpen = true; this.$('bCtlS').focus(); } else this.open('pause'); };
    this.$('bHelp').onclick = () => this.open('help'); this.$('helpX').onclick = () => this.open('pause');
    this.$('bOpts').onclick = () => this.open('opts'); this.$('optsX').onclick = () => this.open('pause');
    let armed2 = false;
    this.disarm = () => { armed2 = false; this.$('bRestart').textContent = 'Start over'; }; // every pause starts disarmed
    this.$('bRestart').onclick = () => {
      if (!armed2) { armed2 = true; this.$('bRestart').textContent = 'Click again to erase progress'; return; }
      this.disarm(); G.wipe(); this.close(); G.start(null);
    };
    G.onMapKey = () => { if (!G.running) return; if (this.cur === 'map') this.close(); else if (!G.uiOpen) this.map(); };
    this.$('mapX').onclick = () => this.close();
    G.onPauseKey = () => {
      if (!G.running) return;
      if (G.uiOpen) { if (this.cur !== 'end') this.close(); }
      else this.open('pause');
    };
    G.uiOpen = true; this.cur = 'start';
  },
  open(id) { this.close(true); if (id === 'pause' || id === 'opts') { if (this.disarm) this.disarm(); if (id === 'pause') this.fillLeads(); } if (G.player) G.player.shotHold = null; this.cur = id; this.$(id).classList.add('show'); G.uiOpen = true; Input.clear(); const b = this.$(id).querySelector('button.pri, button'); if (b) b.focus(); },
  close(keep) { document.querySelectorAll('.ov').forEach(o => o.classList.remove('show')); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); if (!keep) { G.uiOpen = false; this.cur = null; Input.clear(); } },
  // Skill tree: a board of hex nodes, one arm per branch out from a hub. Click a node to see it; learn it from the side panel.
  // back: a station to return to when done.
  BRANCH_COL: { blade: '#ffb26b', motion: '#7ff7e4', pistol: '#9fc2ff' },
  skillTree(back) {
    // a honeycomb: one row per branch, tier 1 on the left; alternate rows sit half a hex over
    const S = G.save, el = this.$('perkBody'), sp = S.sp || 0, R = 59, DX = 112, DY = 98, X0 = 205, Y0 = 70;
    const row = { blade: 0, motion: 1, pistol: 2 };
    const pos = P => { const r = row[P.branch]; return [X0 + (P.tier - 1) * DX + (r % 2) * DX / 2, Y0 + r * DY]; };
    const hex = (x, y, r) => Array.from({ length: 6 }, (_, i) => { const a = Math.PI / 6 + i * Math.PI / 3; return `${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`; }).join(' ');
    const state = P => S.perks[P.id] ? 'own' : G.canTakePerk(P) ? 'open' : 'locked';
    if (!this.treeSel || !PERKS.some(p => p.id === this.treeSel)) this.treeSel = (PERKS.find(p => state(p) === 'open') || PERKS[0]).id;
    const words = n => { const w = n.split(' '); if (w.length < 2 || n.length < 10) return [n]; const h = Math.ceil(w.length / 2); return [w.slice(0, h).join(' '), w.slice(h).join(' ')]; };
    let lines = '', nodes = '', labels = '';
    for (const B of BRANCHES) {
      const ps = PERKS.filter(p => p.branch === B.id).sort((a, b) => a.tier - b.tier), col = this.BRANCH_COL[B.id];
      for (let i = 1; i < ps.length; i++) { const [ax, ay] = pos(ps[i - 1]), [bx, by] = pos(ps[i]); lines += `<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" class="lk ${S.perks[ps[i].id] ? 'on' : ''}" style="--c:${col}"/>`; }
      const [fx, fy] = pos(ps[0]); labels += `<text x="${fx - R - 14}" y="${fy + 6}" class="bl" fill="${col}" text-anchor="end">${B.name.toUpperCase()}</text>`; // the branch name before its first node
      for (const P of ps) {
        const [x, y] = pos(P), st = state(P), sel = P.id === this.treeSel, w = words(P.name);
        nodes += `<g class="hx ${st}${sel ? ' sel' : ''}" data-perk="${P.id}" tabindex="0" role="button" aria-label="${P.name}, ${st === 'own' ? 'learned' : st === 'open' ? 'can learn' : 'locked'}" style="--c:${col}">
          <polygon points="${hex(x, y, R)}"/><polygon class="in" points="${hex(x, y, R - 6)}"/>
          ${w.map((t, i) => `<text x="${x}" y="${y + 4 + (i - (w.length - 1) / 2) * 19}"${t.length > 10 ? ' style="font-size:15px"' : ''}>${t}</text>`).join('')}</g>`;
      }
    }
    const P = PERKS.find(p => p.id === this.treeSel), B = BRANCHES.find(b => b.id === P.branch), st = state(P), r = perkReq(P);
    const why = st === 'own' ? 'Learned' : r && !S.perks[r.id] ? `Learn ${r.name} first` : !sp ? 'Needs a skill point — beat a guardian or the Excavator' : '';
    el.innerHTML = `<h2>Skill tree</h2>
      <p class="muted">Each guardian and the Excavator grant one skill point. Each branch is learned from left to right.</p>
      <p class="big">${sp} <small>skill point${sp === 1 ? '' : 's'} to spend</small></p>
      <div class="stree">
        <svg viewBox="0 0 ${X0 + 3 * DX + DX / 2 + R + 10} ${Y0 + 2 * DY + R + 10}" class="hexmap" role="group" aria-label="Skill tree">${lines}${labels}${nodes}</svg>
        <div class="sdet" style="--c:${this.BRANCH_COL[P.branch]}">
          <p class="br">${B.name} · tier ${P.tier}</p><h3>${P.name}</h3><p>${P.desc}</p>
          ${st === 'open' ? `<button class="pri" id="sLearn">Learn · 1 point</button>` : `<p class="muted">${why}</p>`}
        </div>
      </div>
      <div class="row end"><button class="${st === 'open' ? '' : 'pri'}" id="treeX">${back ? 'Back to station' : sp ? 'Later' : 'Done'}</button></div>`;
    el.querySelectorAll('[data-perk]').forEach(n => { const pick = () => { this.treeSel = n.dataset.perk; this.skillTree(back); const m = this.$('perkBody').querySelector(`[data-perk="${n.dataset.perk}"]`); if (m) m.focus(); }; n.onclick = pick; n.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }; });
    const L = this.$('sLearn'); if (L) L.onclick = () => { G.applyPerk(P.id); this.skillTree(back); };
    this.$('treeX').onclick = () => back ? this.station(back) : this.close();
    if (this.cur !== 'perk') this.open('perk');
  },
  // Stats: spend experience on levels — Vitality, Endurance, Strength
  stats(st) {
    const S = G.save, p = G.player, cost = levelCost(S.level), el = this.$('stBody');
    const attrs = [['vit', 'Vitality', `Max health ${p.maxHp} → ${p.maxHp + 10}`], ['end', 'Endurance', `Max stamina ${p.maxSt} → ${p.maxSt + 8}`], ['str', 'Strength', `Melee damage +${S.lv.str * 6}% → +${S.lv.str * 6 + 6}%`]];
    el.innerHTML = `<h2>Stats</h2>
      <div class="row spread"><span class="big">${S.xp.toLocaleString()} <small>experience</small></span><span class="muted">Level ${S.level} · next level costs ${cost.toLocaleString()}</span></div>
      <div class="attr">${attrs.map(([k, n, d]) => `<b>${n} <small>${S.lv[k]}</small></b><span class="muted">${d}</span><button data-lv="${k}" ${S.xp < cost ? 'disabled' : ''}>Level up</button>`).join('')}</div>
      <div class="row end"><button class="pri" id="statX">Back to station</button></div>`;
    el.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { const c = levelCost(S.level); if (S.xp < c) return; S.xp -= c; S.level++; S.lv[b.dataset.lv]++; p.hp = p.maxHp; p.st = p.maxSt; Sfx.play('pickup'); G.persist(); this.stats(st); });
    this.$('statX').onclick = () => this.station(st);
  },
  // Area map: what you've explored, stations, guardians, items and where your experience fell
  map() {
    const S = G.save, cv = this.$('mapC'), pr = REALMS.find(R => R.name === ((G.region && G.region.realm) || 'The Frontier')) || REALMS[0];
    this.$('mapTitle').textContent = pr.name;
    const X0 = pr.x0, Wt = pr.x1 - pr.x0, Ht = World.H, k = Math.max(3, Math.floor(Math.min((innerWidth - 120) / Wt, (innerHeight - 260) / Ht)));
    const dpr = Math.min(2, window.devicePixelRatio || 1); cv.width = Wt * k * dpr; cv.height = Ht * k * dpr; cv.style.width = Wt * k + 'px'; cv.style.height = Ht * k + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#140e0d'; g.fillRect(0, 0, Wt * k, Ht * k);
    const seen = (x, y) => x >= X0 && y >= 0 && x < X0 + Wt && y < Ht && G.seen[y * World.W + x];
    g.save(); g.translate(-X0 * k, 0); // world tiles → this realm's map
    for (let y = 0; y < Ht; y++) for (let x = X0; x < X0 + Wt; x++) {
      if (!seen(x, y)) continue;
      const v = World.get(x, y), i = y * World.W + x;
      if (v === 6 && !S.cleared[AREA_GATES[World.gid[i]].region]) g.fillStyle = '#d9782f';
      else if (v === 5 && !S.bossDead) g.fillStyle = '#8a929a';
      else if (World.isFloorV(v)) { const P = FLOOR_PAL[World.f[i] || 2]; g.fillStyle = rgb(P[0] * .8, P[1] * .8, P[2] * .8); }
      else if (v === 2) g.fillStyle = '#7a5638';
      else if (v === 7) g.fillStyle = '#4a6a34';
      else if (v === 4) g.fillStyle = '#3d454d';
      else continue;
      g.fillRect(x * k, y * k, k + .5, k + .5);
    }
    const dot = (tx, ty, col, r, label, lcol) => {
      const x = (tx + .5) * k, y = (ty + .5) * k; g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.strokeStyle = '#140e0d'; g.lineWidth = 2; g.stroke();
      if (label) { g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(20,14,12,.9)'; g.strokeText(label, x, y - r - 5); g.fillStyle = lcol || col; g.fillText(label, x, y - r - 5); }
    };
    g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center';
    for (const R of REGIONS) {
      let any = false; for (let y = R.y0; y < R.y1 && !any; y++) for (let x = R.x0; x < R.x1; x++) if (seen(x, y)) { any = true; break; }
      if (!any) continue; const x = (R.x0 + R.x1) / 2 * k, y = (R.y0 + R.y1) / 2 * k;
      g.lineWidth = 4; g.strokeStyle = 'rgba(20,14,12,.8)'; g.strokeText(R.name, x, y); g.fillStyle = 'rgba(243,231,210,.85)'; g.fillText(R.name, x, y);
    }
    for (const k2 of PICKUPS) if (seen(k2.x, k2.y) && !S.taken[k2.id]) dot(k2.x, k2.y, k2.kind === 'vigor' ? '#e0503f' : k2.kind === 'ammo' || k2.kind === 'drum' ? '#8ff7ff' : k2.kind === 'coil' ? '#c87533' : '#5ff2d6', 4);
    for (const st of STATIONS) if (seen(st.x, st.y)) dot(st.x, st.y, S.stations[st.id] ? '#5ff2d6' : '#8a847a', 6, S.stations[st.id] ? st.name : 'Station (not attuned)');
    for (const e of G.enemies) if ((e.d.mini || e.d.boss) && !e.dead && seen(Math.floor(e.home.x / TILE), Math.floor(e.home.y / TILE))) dot(e.home.x / TILE - .5, e.home.y / TILE - .5, '#d9483b', 7, e.d.name, '#ff8a7a');
    if (seen(RELAY.x, RELAY.y)) dot(RELAY.x, RELAY.y, '#f3e7d2', 5, RELAY.name, '#f3e7d2');
    const p = G.player, px = p.x / TILE * k, py = p.y / TILE * k;
    g.save(); g.translate(px, py); g.rotate(p.face); g.fillStyle = '#fff'; g.strokeStyle = '#140e0d'; g.lineWidth = 2; g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -6); g.lineTo(-3, 0); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.restore();
    this.open('map');
  },
  fillLeads() {
    const el = this.$('leads'); if (!el || !G.save) return;
    const open = Story.leads(), done = Story.done();
    el.innerHTML = open.length ? `<h3>Leads</h3>${open.map(([t, d]) => `<p class="muted"><b style="color:var(--ink)">${t}</b> — ${d}</p>`).join('')}` : '';
  },
  // A conversation: one line at a time; Space, Enter or the button continues
  dialog(n, lines, onDone) {
    let i = 0; const T = this.$('tkT'), B = this.$('tkB'), R = this.$('tkR'), N = this.$('tkN');
    T.textContent = n.name; R.textContent = n.role;
    const show = () => { B.textContent = lines[i].replace(/\n/g, '\n\n'); B.classList.toggle('static', lines[i].startsWith('[static]')); B.classList.toggle('human', !!n.human || /^[A-Z]+: |^\[/.test(lines[i])); N.textContent = i < lines.length - 1 ? 'Continue' : 'Done';
      N.disabled = true; clearTimeout(this.guard); this.guard = setTimeout(() => { N.disabled = false; N.focus(); }, 400); }; // a held key (a dodge mid-fight) can't skip a line unread
    N.onclick = () => { if (++i < lines.length) show(); else { this.close(); onDone && onDone(); } };
    this.open('talk'); show();
  },
  // A recording (a last-cam transcript or the tapped call). onClose runs after it is dismissed.
  reader(log, onClose) {
    this.$('rdT').textContent = log.t; this.$('rdS').textContent = log.src || ''; this.$('rdB').textContent = log.b.replace(/\n/g, '\n\n');
    this.$('rdB').classList.toggle('human', log.style === 'recorder');
    this.$('rdX').onclick = () => { this.close(); onClose && onClose(); };
    this.open('reader');
  },
  station(st) {
    const S = G.save, cost = levelCost(S.level), el = this.$('stBody');
    const wb = slot => S.owned.map(w => `<button data-slot="${slot}" data-w="${w}" class="${S.slots[slot] === w ? 'pri' : ''}" ${S.slots[1 - slot] === w ? 'disabled' : ''}>${WEAPONS[w].name}</button>`).join('');
    const others = STATIONS.filter(s => s.id !== st.id && S.stations[s.id]);
    el.innerHTML = `
      <h2>${st.name}</h2>
      <p class="muted">Rested. Health, injectors and ammunition restored. Creatures have returned everywhere except here.</p>
      <h3>Stats</h3><div class="row"><span class="muted">Level ${S.level} · ${S.xp.toLocaleString()} experience · Vitality ${S.lv.vit} · Endurance ${S.lv.end} · Strength ${S.lv.str}</span><button id="stStats" class="${S.xp >= cost ? 'pri' : ''}">${S.xp >= cost ? 'Level up' : 'View stats'}</button></div>
      <h3>Skill tree</h3><div class="row"><span class="muted">${Object.keys(S.perks).length ? PERKS.filter(p => S.perks[p.id]).map(p => p.name).join(' · ') : 'Nothing learned yet'}</span><button id="stTree" class="${S.sp ? 'pri' : ''}">${S.sp ? `Spend ${S.sp} skill point${S.sp === 1 ? '' : 's'}` : 'View skill tree'}</button></div>
      <h3>Loadout</h3>
      <div class="slot"><span class="muted">Slot 1</span><div class="row">${wb(0)}</div></div>
      <div class="slot"><span class="muted">Slot 2</span><div class="row">${wb(1)}</div></div>
      ${others.length ? `<h3>Travel</h3><div class="row">${others.map(s => `<button data-go="${s.id}">${s.name}</button>`).join('')}</div>` : ''}
      <div class="row end"><button class="pri" id="stX">Leave station</button></div>`;
    this.$('stStats').onclick = () => this.stats(st);
    el.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => { S.slots[+b.dataset.slot] = b.dataset.w; G.persist(); this.station(st); });
    el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { G.travel(STATIONS.find(s => s.id === b.dataset.go)); this.close(); });
    this.$('stX').onclick = () => this.close();
    this.$('stTree').onclick = () => this.skillTree(st);
    if (this.cur !== 'station') this.open('station');
  },
  end(region) {
    const S = G.save, m = Math.floor(S.playTime / 60), s = Math.floor(S.playTime % 60);
    const done = Story.done(), v = region === 'verdant';
    this.$('endBody').innerHTML = `<h1>${v ? 'The Verdant' : 'The Frontier'}</h1><p class="sub">${v ? 'Region 2 complete · next: the Foundry' : 'Region 1 complete · next: the Verdant'}</p>
      ${v ? [VERDANT.endOpen, VERDANT.endDeal, VERDANT.endClose].map(t => `<p>${t}</p>`).join('') : Story.endingHTML()}
      ${done.length ? `<h3>Leads followed</h3><p class="muted">${done.join('<br>')}</p>` : ''}
      <div class="stats"><div><b>${m}:${String(s).padStart(2, '0')}</b><span>time</span></div><div><b>${S.deaths}</b><span>deaths</span></div><div><b>${S.level}</b><span>level</span></div><div><b>${S.owned.length} / ${Object.keys(WEAPONS).length}</b><span>weapons found</span></div><div><b>${PICKUPS.filter(k => k.kind === 'injector' && S.taken[k.id]).length} / ${PICKUPS.filter(k => k.kind === 'injector').length}</b><span>injectors found</span></div><div><b>${PICKUPS.filter(k => k.kind === 'vigor' && S.taken[k.id]).length} / ${PICKUPS.filter(k => k.kind === 'vigor').length}</b><span>vigor grafts found</span></div></div>
      <div class="row"><button class="pri" id="endKeep">Keep exploring</button><button id="endNew">Start over</button></div>`;
    this.$('endKeep').onclick = () => { this.close(); if (!v) { const p = G.player; p.x = T2P(141); p.y = T2P(64); } };
    this.$('endNew').onclick = () => { G.wipe(); this.close(); G.start(null); };
    this.open('end');
  }
};

window.addEventListener('load', () => G.init());
