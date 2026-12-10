G.init(); Story.radio = () => {}; Story.onDeath = () => {}; Story.update = () => {}; Intro.start = () => {}; Story.playScene = id => { Story.seen()[id] = true; }; // no flashbacks for the bot
G.hudReveal = k => { G.save.hud[k] = true; }; // nor HUD tips, which pause the game // the bot doesn't listen to Vance (his lines pause the game)
const inReg = name => e => e.spawn !== undefined && (regionAt(SPAWNS[e.spawn][1], SPAWNS[e.spawn][2]) || {}).name === name;
const at = (x, y) => P => { P.x = T2P(x); P.y = T2P(y); };
const S = (fn) => ({ save: fn });
const scen = [
  ['Dust Flats (Monoblade)', { place: at(40, 63) }, inReg('Dust Flats')],
  ['Collapsed Hollow', { save: s => { s.broken.hollow = true; }, place: at(33, 47) }, inReg('Collapsed Hollow')],
  ['Outpost Kestrel (Monoblade+Hammer)', { save: s => { s.owned.push('hammer'); s.slots[1] = 'hammer'; }, place: at(64, 24) }, inReg('Relay Outpost Kestrel')],
  ['Quarry (Monoblade+Daggers)', { save: s => { s.owned.push('daggers'); s.slots[1] = 'daggers'; s.lv = { vit: 1, end: 1, str: 1 }; }, place: at(90, 25) }, inReg('Open-Cut Quarry')],
  ['Mini · Swarm Mother (Monoblade)', { solo: 'mother', place: at(56, 54) }, e => e.type === 'mother' || e.minion],
  ['Mini · Bulwark Captain (Monoblade+Hammer)', { solo: 'captain', save: s => { s.owned.push('hammer'); s.slots[1] = 'hammer'; }, place: at(70, 26) }, e => e.type === 'captain'],
  ['Mini · Alpha Crusher (Monoblade+Daggers)', { solo: 'alpha', save: s => { s.owned.push('daggers'); s.slots[1] = 'daggers'; s.lv = { vit: 1, end: 1, str: 1 }; }, place: at(100, 33) }, e => e.type === 'alpha'],
  ['Boss · Monoblade, level 1', { place: at(121, 64) }, e => e.d.boss],
  ['Boss · Rift Daggers, level 1', { save: s => { s.owned.push('daggers'); s.slots[0] = 'daggers'; }, place: at(121, 64) }, e => e.d.boss],
  ['Boss · Hammer, level 1', { save: s => { s.owned.push('hammer'); s.slots[0] = 'hammer'; }, place: at(121, 64) }, e => e.d.boss],
  ['Boss · Monoblade, levelled (+3 each, 4 inj)', { save: s => { s.lv = { vit: 3, end: 3, str: 3 }; s.maxInj = 4; s.inj = 4; }, place: at(121, 64) }, e => e.d.boss],
  ...BRANCHES.map(B => ['Boss · Monoblade, full ' + B.name + ' branch', { save: s => { for (const p of PERKS) if (p.branch === B.id) s.perks[p.id] = true; s.ammo = 24; }, place: at(121, 64) }, e => e.d.boss]),
];
const N = typeof TRIALS !== 'undefined' ? TRIALS : 10;
for (const [name, setup, scope] of scen) for (const skill of (typeof SKILLS !== 'undefined' ? SKILLS : ['weak', 'average', 'good'])) {
  const rs = []; for (let i = 0; i < N; i++) rs.push(encounter(name, setup, scope, skill, name.startsWith('Boss') ? 420 : 300));
  const wins = rs.filter(r => r.win), to = rs.filter(r => r.timeout).length;
  if (typeof OUT !== 'undefined') { const av = (a, f) => a.length ? +(a.reduce((s, r) => s + f(r), 0) / a.length).toFixed(2) : null; OUT.push({ scenario: name, skill, trials: N, wins: wins.length, timeouts: to, winTime: av(wins, r => r.t), hpLeft: av(wins, r => r.hp / r.max), injUsed: av(wins, r => r.used), hitsTaken: av(rs, r => r.hits), lossTime: av(rs.filter(r => !r.win && !r.timeout), r => r.t), bossHpOnLoss: name.startsWith('Boss') ? av(rs.filter(r => !r.win), r => r.bossHp || 0) : null }); }
  const avg = (a, f) => a.length ? (a.reduce((s, r) => s + f(r), 0) / a.length) : NaN;
  print(`${name.padEnd(44)} ${skill.padEnd(8)} win ${String(wins.length).padStart(2)}/${N}${to ? ` (timeouts ${to})` : ''}  time ${avg(wins, r => r.t).toFixed(0)}s  hp left ${avg(wins, r => r.hp / r.max * 100).toFixed(0)}%  inj used ${avg(wins, r => r.used).toFixed(1)}  hits taken ${avg(rs, r => r.hits).toFixed(1)}${name.startsWith('Boss') ? `  boss hp left on loss ${(avg(rs.filter(r=>!r.win), r => r.bossHp || 0) * 100).toFixed(0)}%  time to die ${avg(rs.filter(r=>!r.win&&!r.timeout), r => r.t).toFixed(0)}s` : ''}`);
}
