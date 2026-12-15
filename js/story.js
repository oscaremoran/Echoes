'use strict';
// ── Story: THE BIG SCORE (text in data.js: RADIO, SCENES, TUNNEL, RELAY_TEXT, VANCE_SPOT, ENDING).
// Vance talks over the radio; his dead crew's last moments replay as holograms when you clear the area it happened in;
// he blows the service tunnel in your face; after the Excavator falls he confronts you and you split it.
// Nothing story-related starts while an enemy is hunting you (G.engaged()), except the boss's own lines.
// State lives in G.save.q:
//   heard — radio keys already played · seen — last-cams watched · relay — 'active' | 'done' · coils — carried
//   deal — 'deal' once Vance has talked you into splitting it
const RELAY = { x: 61, y: 33, name: 'Relay K-7', role: 'Kestrel maintenance terminal' };
const SPEAKER_COL = { VANCE: '#ffb26b', 'VANCE (radio)': '#ffb26b', PIKE: '#7ff7e4', REYES: '#7ff7e4', HALE: '#c8e0a8' };

const Story = {
  radioQ: [], gap: 0, calmT: 0, transient: {}, scene: null, cut: null, runner: null, openFrom: null, vance: null, confrontT: null, lastTaunt: -1,
  q() { const S = G.save; return S.q || (S.q = {}); },
  seen() { const q = this.q(); return q.seen || (q.seen = {}); },
  reset() { // a fresh session (new game or continue)
    this.radioQ = []; this.gap = 1.2; this.transient = {}; this.scene = null; this.confrontT = null; this.core = null;
    this.vance = { x: T2P(VANCE_SPOT.x), y: T2P(VANCE_SPOT.y), face: .6, walk: 0 };
    this.cut = null; this.runner = G.save.broken.tunnel ? null : { x: T2P(TUNNEL.vance[0]), y: T2P(TUNNEL.vance[1]), face: Math.PI, walk: 0, a: 1, leaving: false };
    const H = this.q().heard; this.openFrom = H && H.open ? null : { x: G.player.x, y: G.player.y }; // his first line waits for your first steps
  },

  // ── Vance's radio: each line plays in the conversation panel, which pauses the game.
  // once: play only the first time ever (saved); otherwise once per life (boss lines)
  radio(key, once = true) {
    const q = this.q(), H = q.heard || (q.heard = {});
    if (once) { if (H[key]) return; H[key] = true; G.persist(); } else { if (this.transient[key]) return; this.transient[key] = true; }
    if (RADIO[key]) this.radioQ.push(RADIO[key]);
  },
  updRadio(rdt) {
    if (G.engaged() && !G.bossActive) this.calmT = .8; else this.calmT -= rdt; // he waits until the fight is over
    if (G.uiOpen || this.scene || this.cut || this.calmT > 0 || !this.radioQ.length || (this.gap -= rdt) > 0) return;
    const lines = this.radioQ.shift(); Sfx.play('radio');
    UI.dialog(this.VANCE_TALK, lines, () => { this.gap = .35; });
  },
  VANCE_TALK: { name: 'Vance', role: 'On the radio', human: true },
  onRegion(name) { const k = { 'Dust Flats': 'flats', 'Relay Outpost Kestrel': 'kestrel', 'Open-Cut Quarry': 'quarry', 'Excavation Shaft': 'shaft', 'Camp Thornwell': 'thornwell', 'The Canopy Floor': 'canopy' }[name]; if (k) this.radio(k); },
  onMini(type) { if (type !== 'alpha' || this.seen().reyes2) this.radio(type); },
  onBoss(phase) { this.radio(phase > 1 ? 'boss' + phase : 'boss', false); },
  onDeath() {
    if (G.bossActive) { this.radioQ = []; this.radio(G.boss && G.boss.type === 'gardener' ? 'gardenerDeath' : 'bossDeath', false); this.gap = 1.2; return; }
    if (G.save.bossDead || Math.random() < .5) return;
    let i; do i = Math.floor(Math.random() * RADIO.taunts.length); while (i === this.lastTaunt && RADIO.taunts.length > 1);
    this.lastTaunt = i; this.radioQ.push([RADIO.taunts[i]]); this.gap = 1.2; // after the fall has sunk in
  },
  onRespawn() { this.transient = {}; },
  onPickup(k) {
    const q = this.q();
    if (k.kind === 'coil') { q.coils = (q.coils || 0) + 1; G.toast(q.relay ? `Relay coil ${q.coils} of 3 — Kestrel’s relay terminal needs these` : 'Relay coil', 3); } // the quest itself starts at the terminal
    if (k.kind === 'weapon' && k.w === 'hammer') this.radio('hammer');
    if (k.kind === 'weapon' && k.w === 'whip') this.radio('whip');
  },

  // ── Kestrel's relay terminal
  near(p) { return Math.hypot(p.x - T2P(RELAY.x), p.y - T2P(RELAY.y)) < 48 ? RELAY : null; },
  useTerminal() {
    const q = this.q(), S = G.save; let screens, after = null;
    if (q.relay === 'done') screens = RELAY_TEXT.idle;
    else if ((q.coils || 0) >= 3) { q.relay = 'done'; S.maxInj++; S.inj++; screens = RELAY_TEXT.restore; after = () => this.revealAll(); }
    else if (!q.relay || !(q.heard && q.heard.coils)) { q.relay = 'active'; screens = RELAY_TEXT.first.concat(q.coils ? RELAY_TEXT.progress(q.coils) : []); after = () => this.radio('coils'); }
    else screens = RELAY_TEXT.progress(q.coils || 0);
    UI.dialog(RELAY, screens, () => { G.persist(); if (after) after(); });
  },
  revealAll() { // the restored uplink syncs the old survey: the whole map
    const W = World.W; for (let i = 0; i < G.seen.length; i++) { if (i % W >= VERDANT_X) continue; const v = World.t[i]; if (v !== 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => World.isFloorV(World.t[i + dx + dy * W]))) G.seen[i] = 1; }
    G.persist(); G.toast('Survey map synced — your map is complete (M)', 3.5); Sfx.play('station');
  },

  // ── leads (HUD tracker, pause menu) and the ending
  leads() {
    const q = this.q(), out = [];
    if (q.relay === 'active') out.push(['Vance’s coils', (q.coils || 0) >= 3 ? 'Bring the coils to Kestrel’s relay terminal' : `Find the relay coils Vance pulled · ${q.coils || 0}/3`]);
    if (G.save.bossDead && !q.deal) out.push(['Vance', 'He’s waiting by the rocks in the Deep Bore']);
    return out;
  },
  done() {
    const q = this.q(), n = Object.keys(this.seen()).length, out = [];
    if (q.relay === 'done') out.push('Vance’s coils — Kestrel’s relay is back online');
    out.push(`Last-cams watched — ${n} of ${Object.keys(SCENES).length}`);
    return out;
  },
  endingHTML() {
    const q = this.q();
    return [ENDING.open, ENDING.deal, ENDING.close].map(t => `<p>${t}</p>`).join('');
  },
  hasNews() { const q = this.q(); return !q.relay || (q.relay === 'active' && (q.coils || 0) >= 3); },

  // ── Vance in the Deep Bore: pinned through the fight, then he confronts you, then he follows you or he doesn't
  // someone still has something to say: Vance's radio, or his confrontation after the Excavator falls
  busy() { return this.radioQ.length > 0 || !!this.scene || !!this.cut || (G.save.bossDead && !this.q().deal) || VStory.busy(); },
  nearVance(p) { return G.save.bossDead && !this.q().deal && dist(p, this.vance) < 70; },
  update(dt) {
    const S = G.save, q = this.q(), V = this.vance, p = G.player;
    if (!p || p.state === 'dead') return;
    if (this.openFrom && dist(p, this.openFrom) > 3 * TILE) { this.openFrom = null; this.radio('open'); }
    // the service tunnel: halfway along, the bomb
    const Rn = this.runner;
    if (Rn && !Rn.leaving && !this.cut && p.x / TILE > World.TUNNEL_BOMB.x - 6 && p.x / TILE < World.TUNNEL_BOMB.x && Math.abs(p.y / TILE - World.TUNNEL_BOMB.y - .5) < 4) this.startCut();
    if (Rn && Rn.leaving) { Rn.face = 0; Rn.x += 130 * dt; Rn.walk += 130 * dt * .15; if (Rn.x > T2P(TUNNEL.vance[0] + 6)) Rn.a -= dt * 1.5; if (Rn.a <= 0) this.runner = null; }
    if (!S.bossDead || q.split) return; // in the Verdant he goes his own way (js/verdant.js)
    if (!q.deal) { // the core rolls to your feet; he limps over, pistol up, then talks
      if (!this.core) { const B = G.boss && G.boss.type === 'excavator' ? G.boss : null; this.core = { x: B ? B.x : p.x + 60, y: B ? B.y : p.y, rot: 0 }; }
      const C = this.core, cd = dist(C, p); if (cd > 30) { const a = angTo(C, p), n = Math.min(cd - 30, 120 * dt); C.x += Math.cos(a) * n; C.y += Math.sin(a) * n; C.rot += n / 9; }
      const d = dist(V, p);
      if (d > 60 && d < 700) this.step(V, angTo(V, p), 70 * dt);
      if (this.confrontT === null) this.confrontT = 1.6;
      if (!G.uiOpen && !G.dying && this.confrontT > 0 && (this.confrontT -= dt) <= 0) this.confront();
    } else { // partners: he tags along behind you
      const d = dist(V, p);
      if (d > 900) { V.x = p.x - Math.cos(p.face) * 60; V.y = p.y - Math.sin(p.face) * 60; }
      else if (d > 70) this.step(V, angTo(V, p), Math.min(d - 60, 280 * dt));
    }
  },
  step(V, a, n) {
    const nx = V.x + Math.cos(a) * n, ny = V.y + Math.sin(a) * n; V.face = a;
    if (!World.solidPx(nx, V.y)) V.x = nx; if (!World.solidPx(V.x, ny)) V.y = ny; V.walk += n * .15;
  },
  confront() { // no choice: you split it with him
    const q = this.q(), who = { name: 'Vance', role: 'In the Deep Bore', human: true };
    UI.dialog(who, ENDING.confront.concat(ENDING.reply), () => {
      q.deal = 'deal'; G.persist(); Sfx.play('station');
      G.perkPending = G.save.sp > 0 ? .8 : 0; // the skill point from the Excavator, once he's done (also after a reload)
    });
  },

  // ── the service tunnel: you see the bomb and back off, Vance blows it, laughs, gloats, and leaves
  startCut() { const p = G.player; this.cut = { t: 0, x0: p.x, y0: p.y, boom: false, talked: false }; p.vx = p.vy = 0; G.banner = null; Input.clear(); },
  updCut(rdt) {
    const C = this.cut, p = G.player, B = World.TUNNEL_BOMB, bx = T2P(B.x), by = T2P(B.y), t0 = C.t; C.t += rdt;
    p.face = p.aim = Math.atan2(by - p.y, bx - p.x);
    if (C.t > .45 && C.t < 1.2) { const u = clamp((C.t - .45) / .7, 0, 1), e = 1 - (1 - u) * (1 - u); p.x = C.x0 - e * 3.5 * TILE; p.walk = (p.walk || 0) + rdt * 14; } // you back away
    if (!C.boom && C.t >= 1.25) {
      C.boom = true; G.save.broken.tunnel = true; World.collapse(); G.persist();
      G.burst(bx, by, 70, '#ffb347', 460, 5, 1.3); G.burst(bx, by, 50, '#8a6a50', 300, 6, 1.6); G.ring(bx, by, 160, '#ffd27a'); G.shakeV = 20;
      Sfx.play('slam'); Sfx.play('break');
    }
    if (C.t >= 3 && !C.talked) { C.talked = true; UI.dialog({ name: 'Vance', role: 'Past the rubble', human: true }, TUNNEL.line, () => { this.cut = null; if (this.runner) this.runner.leaving = true; this.gap = Math.max(this.gap, 1); }); }
    for (const q of G.parts) { q.x += q.vx * rdt; q.y += q.vy * rdt; q.vx *= Math.exp(-4 * rdt); q.vy *= Math.exp(-4 * rdt); q.life -= rdt; } G.parts = G.parts.filter(q => q.life > 0);
    for (const r of G.rings) r.t += rdt; G.rings = G.rings.filter(r => r.t < .45);
    G.shakeV *= Math.exp(-6 * rdt);
    const Rn = this.runner; if (Rn) { G.cam.x = lerp(G.cam.x, (p.x + Rn.x) / 2, 1 - Math.exp(-4 * rdt)); G.cam.y = lerp(G.cam.y, (p.y + Rn.y) / 2, 1 - Math.exp(-4 * rdt)); }
  },

  // ── last-cams: a hologram replay where it happened. The world holds still while it plays; F or Space skips.
  playScene(id) {
    const D = SCENES[id]; this.seen()[id] = true; G.persist();
    const actors = Object.entries(D.actors).map(([name, a]) => ({ name, a, e: a.k === 'human' ? null : new Enemy(a.k, 0, 0), x: 0, y: 0, face: 0, walk: 0, on: false }));
    this.scene = { D, id, t: 0, actors, shots: [], rings: [], parts: [], staticT: 0, door: null };
    G.banner = null; Input.clear(); Sfx.play('radio'); this.posActors(0, 0);
  },
  keyPos(keys, t) {
    if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [t0, x0, y0] = keys[i - 1], [t1, x1, y1] = keys[i], u = (t - t0) / (t1 - t0 || 1); return [lerp(x0, x1, u), lerp(y0, y1, u)]; }
    const L = keys[keys.length - 1]; return [L[1], L[2]];
  },
  look(a, t) { let r = null; for (const [lt, w] of a.look || []) if (t >= lt) r = w; return r; },
  posActors(t, dt) {
    const S = this.scene, by = {};
    for (const A of S.actors) by[A.name] = A;
    for (const A of S.actors) {
      const [tx, ty] = this.keyPos(A.a.keys, t), nx = T2P(tx), ny = T2P(ty), mv = Math.hypot(nx - A.x, ny - A.y);
      if (mv > .3 && dt > 0) { A.face = Math.atan2(ny - A.y, nx - A.x); A.walk += mv * .15; }
      A.x = nx; A.y = ny; A.on = (A.a.from === undefined || t >= A.a.from) && (A.a.to === undefined || t < A.a.to);
    }
    for (const A of S.actors) { const w = this.look(A.a, t); if (w && by[w]) A.face = angTo(A, by[w]); if (A.e) { A.e.x = A.x; A.e.y = A.y; A.e.face = A.face; A.e.anim = A.walk * .4; } }
    return by;
  },
  updScene(rdt) {
    const S = this.scene, D = S.D, t0 = S.t; S.t += rdt;
    if (S.t > .4 && (Input.take('interact') || Input.take('dodge') || Input.take('light'))) return this.endScene();
    const by = this.posActors(S.t, rdt);
    for (const f of D.fx) if (f[0] > t0 && f[0] <= S.t) {
      const A = by[f[2]], B = by[f[3]];
      if (f[1] === 'shot') { S.shots.push({ a: A, b: B, t: 0 }); Sfx.play('shot'); }
      else if (f[1] === 'burst') { for (let i = 0; i < 26; i++) { const an = rand(0, TAU), sp = rand(40, 260); S.parts.push({ x: A.x, y: A.y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, life: rand(.5, 1), crew: !A.e }); } Sfx.play('kill'); }
      else if (f[1] === 'slam') { S.rings.push({ x: A.x + Math.cos(A.face) * 30, y: A.y + Math.sin(A.face) * 30, r: 70, t: 0 }); Sfx.play('slam'); }
      else if (f[1] === 'hit') { S.rings.push({ x: A.x, y: A.y, r: 40, t: 0 }); Sfx.play('hit'); }
      else if (f[1] === 'static') { S.staticT = .7; Sfx.play('radio'); }
      else if (f[1] === 'door') { S.door = { t: f[0], x: f[2], y: f[3], w: f[4] }; Sfx.play('break'); }
    }
    for (const s of S.shots) s.t += rdt; S.shots = S.shots.filter(s => s.t < .35);
    for (const r of S.rings) r.t += rdt; S.rings = S.rings.filter(r => r.t < .5);
    for (const q of S.parts) { q.x += q.vx * rdt; q.y += q.vy * rdt; q.vx *= Math.exp(-3 * rdt); q.vy *= Math.exp(-3 * rdt); q.life -= rdt; } S.parts = S.parts.filter(q => q.life > 0);
    if (S.staticT > 0) S.staticT -= rdt;
    if (S.t >= D.dur) this.endScene();
  },
  endScene() { this.scene = null; Input.clear(); this.gap = Math.max(this.gap, .8); },
  sceneLine() {
    const S = this.scene; let L = null;
    for (const l of S.D.lines) if (S.t >= l[0]) L = l;
    return L && S.t - L[0] < 4.2 ? L : null;
  },

  // ── drawing
  // a person seen from above, the same build as you: cloak, pack, helmet and visor
  drawHuman(g, x, y, face, walk, P) {
    const bob = Math.sin(walk) * 1.5;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(0, 7, 14, 7, 0, 0, TAU); g.fill();
    g.rotate(face);
    g.fillStyle = '#3d3430'; g.fillRect(-4 + bob, -7, 8, 4); g.fillRect(-4 - bob, 3, 8, 4);
    g.fillStyle = P.coat; g.beginPath(); g.moveTo(9, 0); g.quadraticCurveTo(5, -14, -11, -11); g.lineTo(-15, -3); g.lineTo(-15, 3); g.lineTo(-11, 11); g.quadraticCurveTo(5, 14, 9, 0); g.fill();
    g.fillStyle = P.trim; g.beginPath(); g.ellipse(-1, 0, 5, 10, 0, 0, TAU); g.fill();
    g.fillStyle = P.head; g.beginPath(); g.arc(1, 0, 6.5, 0, TAU); g.fill();
    g.fillStyle = P.visor; g.fillRect(4, -3.5, 3, 7);
    if (P.gun) { g.strokeStyle = P.coat; g.lineWidth = 3.5; g.lineCap = 'round'; g.beginPath(); g.moveTo(2, 8); g.lineTo(10, 7); g.stroke(); g.lineCap = 'butt'; g.fillStyle = '#23272c'; g.fillRect(9, 5.2, 11, 3.6); g.fillStyle = '#ffb26b'; g.fillRect(18, 6, 2, 2); } // a pistol in his hand, out and ready
    g.restore();
  },
  VANCE_PAL: { coat: '#5c4a3e', trim: '#d8842f', head: '#2a2420', visor: '#ffb26b' },
  get VANCE_GUN() { return Object.assign({ gun: true }, this.VANCE_PAL); }, // from the Excavator on, he never holsters it
  draw(g, vis) {
    const t = G.time, q = this.q();
    // the relay terminal
    const x = T2P(RELAY.x), y = T2P(RELAY.y);
    if (vis({ x, y }, 80)) {
      G.itemGlow(g, x, y, y - 8, q.relay === 'done' ? '95,242,214' : '255,140,110', !!(G.hover && G.hover.type === 'terminal'), 0);
      g.fillStyle = '#4a525a'; g.fillRect(x - 13, y - 22, 26, 30); g.fillStyle = '#2b3036'; g.fillRect(x - 10, y - 19, 20, 13);
      const on = q.relay === 'done', blink = Math.sin(t * 6) > 0;
      g.fillStyle = on ? '#5ff2d6' : blink ? '#ff6b5a' : '#5a2a26'; g.fillRect(x - 8, y - 17, 16, 9);
      g.fillStyle = '#d8842f'; g.fillRect(x - 13, y - 2, 26, 3);
      g.strokeStyle = '#8a929a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 9, y - 22); g.lineTo(x + 9, y - 44); g.stroke();
      if (on) { g.strokeStyle = `rgba(95,242,214,${.4 + .4 * Math.sin(t * 4)})`; g.beginPath(); g.arc(x + 9, y - 44, 6 + (t * 12) % 10, -2.4, -.7); g.stroke(); }
      if (this.hasNews() && Math.hypot(G.player.x - x, G.player.y - y) < 260) { const b = Math.sin(t * 5) * 2; g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(x, y - 50 + b); g.lineTo(x + 5, y - 58 + b); g.lineTo(x - 5, y - 58 + b); g.fill(); }
    }
    // the service tunnel: the bomb, and Vance waiting past it until it blows
    if (!G.save.broken.tunnel) {
      const bx = T2P(World.TUNNEL_BOMB.x), by = T2P(World.TUNNEL_BOMB.y);
      if (vis({ x: bx, y: by }, 80)) {
        g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(bx, by + 10, 22, 8, 0, 0, TAU); g.fill();
        for (const [dx, dy] of [[-9, 0], [9, 0], [0, -7]]) { g.fillStyle = '#7a3a2a'; g.beginPath(); g.ellipse(bx + dx, by + dy, 8, 10, 0, 0, TAU); g.fill(); g.fillStyle = '#d8842f'; g.fillRect(bx + dx - 8, by + dy - 2, 16, 3); }
        g.fillStyle = '#2b3036'; g.fillRect(bx - 7, by - 2, 14, 8);
        const fast = this.cut ? 14 : 4; g.fillStyle = Math.sin(G.time * fast) > 0 ? '#ff3b2a' : '#5a1a14'; g.beginPath(); g.arc(bx, by + 2, 2.5, 0, TAU); g.fill();
        g.strokeStyle = '#3a3330'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(bx + 6, by + 2); g.quadraticCurveTo(bx + 30, by - 10, bx + 60, by + 4); g.stroke(); // the wire runs to Vance's side
      }
    }
    const Rn = this.runner;
    if (Rn && vis(Rn, 80)) {
      g.save(); g.globalAlpha = clamp(Rn.a, 0, 1); this.drawHuman(g, Rn.x, Rn.y, Rn.face, Rn.walk, this.VANCE_PAL);
      g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb26b'; g.fillText('Vance', Rn.x, Rn.y - 22);
      const C = this.cut;
      if ((C && C.t > 1.8) || Rn.leaving) { const k = C ? clamp((C.t - 1.8) * 3, 0, 1) : 1, j = Math.sin(G.time * 30) * 1.5, b = Math.sin(G.time * 9) * 3; g.globalAlpha *= k; g.font = '700 18px "Chakra Petch",sans-serif'; g.fillStyle = '#ffd27a'; g.fillText(TUNNEL.laugh, Rn.x + j, Rn.y - 44 + b); } // he keeps laughing as he walks off
      g.restore();
    }
    // the Excavator's core, cracked open: a map fragment glints inside
    const C = this.core;
    if (C && G.save.bossDead && !q.deal && vis(C, 60)) {
      const gr = g.createRadialGradient(C.x, C.y, 2, C.x, C.y, 30); gr.addColorStop(0, 'rgba(160,255,240,.5)'); gr.addColorStop(1, 'rgba(95,242,214,0)'); g.fillStyle = gr; g.fillRect(C.x - 30, C.y - 30, 60, 60);
      g.save(); g.translate(C.x, C.y); g.rotate(C.rot); g.fillStyle = '#2a6a62'; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill(); g.fillStyle = '#c8fff4'; g.beginPath(); g.arc(-3, -3, 4, 0, TAU); g.fill();
      g.strokeStyle = '#0e2422'; g.lineWidth = 2; g.beginPath(); g.moveTo(-9, -4); g.lineTo(-1, 1); g.lineTo(-4, 8); g.moveTo(-1, 1); g.lineTo(8, -2); g.stroke(); g.restore();
      drawFragment(g, C.x + 4, C.y - 2);
    }
    // Vance: pinned under rocks until the Excavator falls, then on his feet (the rubble stays where he crawled out)
    const V = this.vance, rb = { x: T2P(VANCE_SPOT.x), y: T2P(VANCE_SPOT.y) };
    if (G.save.bossDead && vis(rb, 60)) { g.fillStyle = '#6e5246'; for (const [dx, dy, r] of [[-14, 8, 11], [6, 12, 10], [-4, 0, 8], [14, 4, 7]]) { g.beginPath(); g.arc(rb.x + dx, rb.y + dy, r, 0, TAU); g.fill(); } }
    if (V && vis(V, 80) && !q.split) {
      const pinned = !G.save.bossDead;
      this.drawHuman(g, V.x, V.y, V.face, V.walk, pinned ? this.VANCE_PAL : this.VANCE_GUN);
      if (pinned) { g.fillStyle = '#6e5246'; for (const [dx, dy, r] of [[-10, 6, 11], [4, 9, 10], [-2, -2, 8], [12, 2, 7]]) { g.beginPath(); g.arc(V.x + dx, V.y + dy, r, 0, TAU); g.fill(); } }
      if (pinned || !q.deal) { g.font = '600 12px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffb26b'; g.fillText('Vance', V.x, V.y - 22); }
      if (!pinned && !q.deal) { const b = Math.sin(t * 5) * 2; g.fillStyle = '#ffd27a'; g.font = '700 14px "Chakra Petch",sans-serif'; g.fillText('!', V.x, V.y - 36 + b); }
    }
  },
  // the hologram, drawn above the darkness: crew in teal, hostiles in red, with scanlines and a flicker
  drawScene(cx, cy, k) {
    const S = this.scene; if (!S) return;
    const c = G.cv, g = G.g; if (!this.hl) { this.hl = document.createElement('canvas'); this.hg = this.hl.getContext('2d'); }
    const L = this.hl, lg = this.hg; if (L.width !== c.width || L.height !== c.height) { L.width = c.width; L.height = c.height; }
    const pass = (crew, col) => {
      lg.globalCompositeOperation = 'source-over'; lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, L.width, L.height);
      lg.setTransform(k, 0, 0, k, c.width / 2 - cx * k, c.height / 2 - cy * k);
      for (const A of S.actors.filter(A => A.on && !A.e === crew).sort((a, b) => a.y - b.y)) {
        lg.save();
        if (A.a.rise) { const s = clamp((S.t - A.a.from) / .6, .05, 1); lg.translate(A.x, A.y); lg.scale(s, s); lg.translate(-A.x, -A.y); }
        if (A.e) A.e.draw(lg); else { lg.translate(A.x, A.y); lg.scale(1.35, 1.35); lg.translate(-A.x, -A.y); this.drawHuman(lg, A.x, A.y, A.face, A.walk, { coat: '#fff', trim: '#777', head: '#222', visor: '#fff' }); }
        lg.restore();
      }
      lg.fillStyle = '#fff';
      for (const q of S.parts) if (q.crew === crew) { lg.globalAlpha = clamp(q.life, 0, 1); lg.fillRect(q.x - 2, q.y - 2, 4, 4); }
      lg.globalAlpha = 1;
      if (crew) {
        lg.strokeStyle = '#fff'; lg.lineWidth = 3;
        for (const s of S.shots) { lg.globalAlpha = 1 - s.t / .35; lg.beginPath(); lg.moveTo(s.a.x, s.a.y); lg.lineTo(s.b.x, s.b.y); lg.stroke(); }
        lg.globalAlpha = 1;
        if (S.door) { const u = clamp((S.t - S.door.t) / .4, 0, 1), x0 = S.door.x * TILE, y0 = S.door.y * TILE + 8, w = S.door.w * TILE; lg.fillStyle = '#fff'; lg.fillRect(x0, y0, w * u, 12); }
      } else for (const r of S.rings) { lg.strokeStyle = '#fff'; lg.globalAlpha = 1 - r.t / .5; lg.lineWidth = 4; lg.beginPath(); lg.arc(r.x, r.y, r.r * (.5 + r.t), 0, TAU); lg.stroke(); lg.globalAlpha = 1; }
      lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-atop';
      lg.globalAlpha = crew ? .62 : .8; lg.fillStyle = col; lg.fillRect(0, 0, L.width, L.height); lg.globalAlpha = 1; // tinted, but the shading shows through
      lg.fillStyle = 'rgba(0,0,0,.4)'; const st = Math.max(3, Math.round(3 * G.dpr)), off = Math.floor(G.time * 30) % st;
      for (let yy = off; yy < L.height; yy += st) lg.fillRect(0, yy, L.width, 1);
      lg.globalCompositeOperation = 'source-over';
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.filter = `blur(${Math.round(7 * G.dpr)}px)`; g.globalAlpha = .7; g.drawImage(L, 0, 0); g.filter = 'none'; // glow
      g.globalAlpha = .82 + .12 * Math.sin(G.time * 23) * Math.sin(G.time * 7); g.drawImage(L, Math.random() < .04 ? rand(-4, 4) * G.dpr : 0, 0);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = .3; g.drawImage(L, 0, 0); g.restore();
    };
    pass(false, 'rgb(255,92,74)');
    pass(true, 'rgb(127,247,228)');
  },
  // screen space: the replay's caption bar, or Vance's radio line
  drawHUD(g, W, H, F) {
    const wrap = (s, max) => { const out = []; let line = ''; for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
    const S = this.scene;
    if (S) {
      g.textAlign = 'left'; g.font = F(700, 14); g.fillStyle = '#7ff7e4'; g.fillText(`▶ ${S.D.name}`, 24, 100);
      g.font = F(500, 13); g.fillStyle = 'rgba(239,230,214,.6)'; g.fillText('F or Space to skip', 24, 118);
      const L = this.sceneLine();
      if (L) {
        g.font = F(500, 19); const lines = wrap(L[2], Math.min(720, W - 80)), bw = Math.min(760, W - 40), bh = 40 + lines.length * 26, by = H - 110 - bh;
        g.fillStyle = 'rgba(12,16,16,.82)'; g.fillRect(W / 2 - bw / 2, by, bw, bh);
        g.textAlign = 'center'; g.font = F(700, 13); g.fillStyle = SPEAKER_COL[L[1]] || '#efe6d6'; g.fillText(L[1], W / 2, by + 22);
        g.font = F(500, 19); g.fillStyle = '#efe6d6'; lines.forEach((s, i) => g.fillText(s, W / 2, by + 48 + i * 26));
      }
      if (S.staticT > 0) { g.fillStyle = `rgba(200,240,235,${S.staticT * .3})`; for (let i = 0; i < 260; i++) g.fillRect(Math.random() * W, Math.random() * H, rand(2, 40), 2); }
      const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .7); vg.addColorStop(0, 'rgba(0,20,20,0)'); vg.addColorStop(1, 'rgba(0,30,28,.45)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
      return;
    }
  }
};
