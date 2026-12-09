// Headless difficulty bot. Plays with a human-ish reaction time and a miss rate.
var Math_random = Math.random;
const SKILL = {
  average: { react: .32, miss: .30 },
  good: { react: .22, miss: .12 },
  // a weak human: slow to read telegraphs, misses half of them, sloppy aim, panic-dodges, greedy, heals late, forgets finishers
  weak: { react: .45, miss: .5, shoot: .03, aimErr: .45, panic: .5, greedy: true, healAt: .3, forgetFin: .6, wrongDodge: .3 },
};
function setAim(x, y) { Input.mouse.last = now(); Input.mouse.x = G.cw / 2 + (x - G.cam.x) * G.scale; Input.mouse.y = G.ch / 2 + (y - G.cam.y) * G.scale; }
function moveDir(a) { const c = Math.cos(a), s = Math.sin(a); if (c > .38) Input.down.right = true; if (c < -.38) Input.down.left = true; if (s > .38) Input.down.down = true; if (s < -.38) Input.down.up = true; }

function makeBot(skill) {
  return { sk: SKILL[skill], seen: new Map(), dodged: new Set(), stats: { dodges: 0, hitsTaken: 0, missed: 0 } };
}
// Does attack step s of enemy e threaten the player where it stands?
function threatens(e, s, P, m = 0) { // m: extra margin, for 'would it reach me if I stepped back in?'
  const d = dist(e, P);
  if (s.special === 'charge') { const fx = Math.cos(e.face), fy = Math.sin(e.face), dx = P.x - e.x, dy = P.y - e.y; return dx * fx + dy * fy > 0 && Math.abs(dx * fy - dy * fx) < e.r + P.r + 20 + m; }
  if (s.special === 'spin') return d < e.r + 62 + P.r + 50 + m;
  if (s.special === 'discharge') return false; // handled by wave/projectile logic
  if (s.proj) return false;
  if (s.shape === 'circle') { const cx = e.x + Math.cos(e.face) * (s.offset || 0), cy = e.y + Math.sin(e.face) * (s.offset || 0); return Math.hypot(P.x - cx, P.y - cy) < s.radius + P.r + 25 + m; }
  const R = s.reach + e.r + P.r + (s.lunge ? s.lunge * s.a * .7 : 0) + 20 + m;
  return d < R && Math.abs(angDiff(e.face, angTo(e, P))) < s.arc / 2 + .5;
}
function botStep(bot, scope) {
  const P = G.player, sk = bot.sk; Input.down = {};
  if (P.state === 'dead' || G.dying) return;
  delete Input.buf.dodge; // a dodge is pressed for this frame's situation only; a stale press would fire toward the enemy later
  const foes = G.enemies.filter(e => !e.dead && !e.dormant && scope(e));
  // ── defence: enemy attacks
  let act = null, wary = false;
  for (const e of foes) {
    if (e.state !== 'attack' || !e.steps) continue;
    const s = e.steps[e.step], w = s.w * e.wmul(), key = e.atk.id + ':' + e.step + ':' + (G.time - e.t).toFixed(2);
    const dkey = e.atk.id + e.step + Math.round((G.time - e.t) * 10);
    if (e.t >= w + (s.a || 0)) continue;
    if (e.t < sk.react) continue; // hasn't "seen" it yet
    if (!bot.seen.has(dkey)) bot.seen.set(dkey, Math_random() < sk.miss ? 'miss' : 'ok');
    if (bot.seen.get(dkey) === 'miss') continue;
    const rem = w - e.t;
    if (s.special === 'spin' && e.t >= w) { act = { type: 'flee', from: e }; continue; }
    if (!s.proj && threatens(e, s, P, 90)) wary = true; // a red wind-up is up: stop starting swings
    if (rem > .4 || !threatens(e, s, P)) continue; // no i-frames: a dodge needs ~0.35s to clear a big red zone
    act = { type: 'dodge', e, s };
    break;
  }
  // projectiles and shock waves
  if (!act) for (const pr of G.projs) {
    if (pr.owner !== 'e' || bot.dodged.has(pr)) continue;
    const d = Math.hypot(pr.x - P.x, pr.y - P.y), toward = (P.x - pr.x) * pr.vx + (P.y - pr.y) * pr.vy > 0;
    if (!toward || d > 70) continue;
    const cross = Math.abs((P.x - pr.x) * pr.vy - (P.y - pr.y) * pr.vx) / Math.hypot(pr.vx, pr.vy); if (cross > P.r + pr.r + 6) continue;
    bot.dodged.add(pr); if (Math_random() < sk.miss) continue;
    act = { type: 'dodgeProj', pr }; break;
  }
  // rings: slide sideways into the nearest gap before the ring arrives
  if (!act) for (const w of G.waves) {
    if (w.hit || w.dmg <= 0 || !w.gaps) continue; const gap = dist(w, P) - w.r; if (gap < 0 || gap > 170) continue;
    const pa = angTo(w, P); if (G.inGap(pa, w.gaps, -.12)) { Input.down = {}; return; }
    if (!bot.dodged.has(w)) { bot.dodged.add(w); w._botMiss = Math_random() < sk.miss; } if (w._botMiss) continue;
    const ng = w.gaps.reduce((b, gg) => Math.abs(angDiff(pa, gg)) < Math.abs(angDiff(pa, b)) ? gg : b, w.gaps[0]);
    const side = angDiff(pa, ng) > 0 ? 1 : -1; moveDir(pa + side * 1.57); if (Math.abs(angDiff(pa, ng)) * dist(w, P) > 90 && P.st > 20 && gap < 90) Input.buf.dodge = now(); return;
  }

  if (sk.panic && P.state === 'free' && Math_random() < sk.panic / 60) { moveDir(Math.random() * TAU); Input.buf.dodge = now(); return; }
  if (act) {
    if (act.type === 'flee') { moveDir(angTo(act.from, P)); return; }
    let a;
    if (act.type === 'dodge') { const s = act.s, e = act.e;
      if (s.shape === 'circle') { const cx = e.x + Math.cos(e.face) * (s.offset || 0), cy = e.y + Math.sin(e.face) * (s.offset || 0); a = Math.atan2(P.y - cy, P.x - cx); }
      else if (s.leap) a = Math.atan2(P.y - e.ly, P.x - e.lx);
      else if (s.special === 'charge') a = e.face + (angDiff(e.face, angTo(e, P)) > 0 ? 1.57 : -1.57);
      else a = angTo(e, P) + (Math.random() < .5 ? .7 : -.7); } // out and to the side
    else if (act.type === 'dodgeProj') a = Math.atan2(act.pr.vy, act.pr.vx) + (Math.random() < .5 ? 1.57 : -1.57);
    if (act.type === 'dodge' && sk.wrongDodge && Math_random() < sk.wrongDodge) a = angTo(P, act.e); // panicked the wrong way, into it
    moveDir(a); if (P.st > 2) { Input.buf.dodge = now(); bot.stats.dodges++; }
    return;
  }
  // ── heal
  const nearest = foes.slice().sort((a, b) => dist(a, P) - dist(b, P))[0];
  if (P.hp < P.maxHp * (sk.healAt || .45) && G.save.inj > 0 && P.state === 'free' && (!nearest || dist(nearest, P) > 170)) { Input.buf.heal = now(); return; }
  if (!nearest) return;
  // ── offence
  const e = nearest, d = dist(e, P);
  if (sk.aimErr) { if (!bot.aimT || G.time > bot.aimT) { bot.aimT = G.time + .4; bot.aimO = (Math_random() * 2 - 1) * sk.aimErr; } const aa = angTo(P, e) + bot.aimO; setAim(P.x + Math.cos(aa) * 100, P.y + Math.sin(aa) * 100); } else setAim(e.x, e.y);
  if (e.state === 'broken' && d < G.finRange(e) - 10 && !(sk.forgetFin && (bot.finRoll ??= Math_random()) < sk.forgetFin)) { Input.buf.light = now(); return; }
  if (e.state !== 'broken') bot.finRoll = undefined;
  const W = P.weapon, reach = W.light[0].reach + e.r - 6;
  const busy = e.state === 'attack' && e.steps && !e.steps[e.step].proj;
  if (!sk.greedy && P.st < 22 && d < 160) { moveDir(angTo(e, P)); return; } // back off to recover stamina
  if (P.hp < P.maxHp * (sk.healAt || .45) && G.save.inj > 0 && d < 170) { moveDir(angTo(e, P)); return; } // disengage to heal
  // shoot occasionally: a round into a wind-up from range interrupts it (mini-bosses and the boss shrug that off)
  if (G.save.ammo > 0 && e.state === 'attack' && e.steps && !e.d.mini && !e.d.boss && !e.steps[e.step].proj && e.t < e.steps[e.step].w * e.wmul() - .15 && d > 110 && Math_random() < (sk.shoot ?? .15)) Input.buf.fire = now();
  if (wary && !sk.greedy) { moveDir(angTo(e, P)); return; } // hold off and ease out until it lands
  if (d > reach) { if (!(busy && d < 200)) moveDir(navDir(P, e.x, e.y)); else moveDir(angTo(P, e) + 1.57); return; }
  if (P.state === 'free' || P.state === 'attack') {
    const open = e.state === 'stagger' || e.state === 'crashed' || e.state === 'broken' || (e.state === 'attack' && e.t > e.steps[e.step].w * e.wmul() + (e.steps[e.step].a || 0));
    Input.buf.light = now();
  }
}


// Grid BFS so the bot can walk around rocks and buildings
const NAV = { t: 0, goal: null, path: null };
function navDir(P, gx, gy) {
  if (World.los(P.x, P.y, gx, gy) && Math.hypot(gx - P.x, gy - P.y) < 260) return Math.atan2(gy - P.y, gx - P.x);
  if (!NAV.path || G.time - NAV.t > .4 || !NAV.goal || Math.hypot(NAV.goal[0] - gx, NAV.goal[1] - gy) > 64) {
    NAV.t = G.time; NAV.goal = [gx, gy];
    const W = World.W, s = Math.floor(P.y / TILE) * W + Math.floor(P.x / TILE), g = Math.floor(gy / TILE) * W + Math.floor(gx / TILE);
    const prev = new Int32Array(W * World.H).fill(-1); prev[s] = s; const q = [s]; let h = 0;
    while (h < q.length) { const i = q[h++]; if (i === g) break; const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = (y + dy) * W + x + dx; if (prev[j] < 0 && !World.solidAt(x + dx, y + dy)) { prev[j] = i; q.push(j); } } }
    const path = []; if (prev[g] >= 0) { let c = g; while (c !== s) { path.push(c); c = prev[c]; } path.reverse(); }
    NAV.path = path;
  }
  const W = World.W; let tgt = null;
  for (let k = Math.min(NAV.path.length - 1, 6); k >= 0; k--) { const i = NAV.path[k], x = T2P(i % W), y = T2P((i / W) | 0); if (World.los(P.x, P.y, x, y)) { tgt = [x, y]; break; } }
  if (!tgt) return Math.atan2(gy - P.y, gx - P.x);
  return Math.atan2(tgt[1] - P.y, tgt[0] - P.x);
}

// Run one encounter. Returns result record.
function encounter(name, setup, scope, skill, limit = 240) {
  const sv = freshSave(); setup.save && setup.save(sv);
  G.start(sv); G.once = {}; G.toasts = [];
  if (setup.solo) { const m = G.pendingMinis.find(o => o.t === setup.solo); G.enemies = G.enemies.filter(e => e.d.boss); G.pendingMinis = []; const e = G.makeEnemy(m.t, m.x, m.y, m.i); G.enemies.push(e); } // one guardian on its own
  const P = G.player; setup.place(P);
  G.cam.x = P.x; G.cam.y = P.y;
  for (const e of G.enemies) if (scope(e) && !e.d.boss) { e.state = 'chase'; }
  const bot = makeBot(skill); let t = 0, hits = 0; const inj0 = G.save.inj; NAV.path = null;
  const hurt = P.hurt.bind(P); P.hurt = (dmg, src, kb) => { hits++; hurt(dmg, src, kb); };
  while (t < limit) {
    __t += 1 / 60; t += 1 / 60; botStep(bot, scope); G.update(1 / 60);
    for (const e of G.enemies) if (scope(e) && !e.d.boss && e.state === 'idle') e.state = 'chase'; // a guardian that arrives after the area is cleared comes for the bot
    if (G.dying) return { name, skill, win: false, t, hp: 0, used: inj0 - G.save.inj, hits, bossHp: G.boss && G.boss.hp / G.boss.maxHp };
    if (G.player !== P) return { name, skill, win: false, t, hp: 0, inj: G.save.inj, hits };
    const left = G.enemies.filter(e => !e.dead && scope(e));
    if (!left.length) return { name, skill, win: true, t, hp: P.hp, max: P.maxHp, used: inj0 - G.save.inj, hits };
  }
  return { name, skill, win: false, timeout: true, t, hp: P.hp, used: inj0 - G.save.inj, hits, bossHp: G.boss && G.boss.hp / G.boss.maxHp };
}
