'use strict';
// ── Balance data. Times in seconds: w = windup, a = active frames, r = recovery.
// cancel = seconds into recovery after which a dodge may cancel the attack.
// early  = fraction of the windup that can still be cancelled (daggers: all of it, hammer: very little).
// ── Player tuning (read by the game and the stats page)
const PLAYER = {
  hp: 100, hpPerVit: 10, st: 100, stPerEnd: 8, dmgPerStr: .06,
  speed: 300, healSpeed: 100,
  stRegen: 60, stDelay: .25, exhaust: 1,
  // dodging is a burst of movement with NO invulnerability: get out of the red zone, don't roll through it.
  // Dodges chained within chainWindow cost more each time, and stamina waits longer to refill after one.
  dodgeCost: 18, dodgeTime: .32, dodgeRecovery: .16, dodgeDelay: .5, chainWindow: .9, chainMul: .6,
  healAmount: 35, healTime: .55, injectors: 3, hurtStun: .2, vigorHp: 15 // each Vigor graft found on the map
};

const WEAPONS = {
  monoblade: {
    key: 'monoblade', name: 'Monoblade', col: '#d6ecff', armorPen: .35, early: .5,
    blurb: 'Balanced blade. Quick three-hit chain, dependable everywhere; heavy armour blunts it.',
    light: [
      { w: .08, a: .10, r: .28, dmg: 11, stg: 8, st: 10, reach: 74, width: 24, lunge: 130, cancel: .10 },
      { w: .07, a: .10, r: .30, dmg: 11, stg: 8, st: 10, reach: 74, width: 24, lunge: 130, cancel: .10 },
      { w: .13, a: .12, r: .44, dmg: 18, stg: 14, st: 12, reach: 82, width: 24, lunge: 200, cancel: .24 }],
    heavy: { w: .42, a: .12, r: .50, dmg: 44, stg: 34, st: 22, reach: 88, width: 24, lunge: 170, cancel: .30, charge: .7 },
    dstrike: { w: .04, a: .12, r: .3, dmg: 18, stg: 14, st: 6, reach: 84, width: 28, lunge: 420, cancel: .15 },
    ability: { name: 'Piercing Lunge', cost: 40, w: .2, a: .16, r: .45, dmg: 32, stg: 26, st: 0, reach: 150, width: 30, lunge: 560, cancel: .3, pierce: true }
  },
  daggers: {
    key: 'daggers', name: 'Rift Daggers', col: '#cdb8ff', armorPen: .1, early: 1, fast: true,
    blurb: 'Blindingly fast four-hit chain, cancellable into a dodge at any time. Skitters off armour.',
    light: [
      { w: .03, a: .05, r: .09, dmg: 7, stg: 6, st: 7, reach: 60, width: 20, lunge: 110, cancel: 0 },
      { w: .03, a: .05, r: .09, dmg: 7, stg: 6, st: 7, reach: 60, width: 20, lunge: 110, cancel: 0 },
      { w: .03, a: .05, r: .09, dmg: 7, stg: 6, st: 7, reach: 60, width: 20, lunge: 110, cancel: 0 },
      { w: .05, a: .06, r: .16, dmg: 12, stg: 10, st: 8, reach: 64, width: 20, lunge: 160, cancel: 0 }],
    heavy: { w: .16, a: .14, r: .20, dmg: 34, stg: 20, st: 20, reach: 66, width: 20, lunge: 520, cancel: .08, charge: .4 },
    dstrike: { w: .02, a: .1, r: .2, dmg: 14, stg: 10, st: 5, reach: 70, width: 24, lunge: 460, cancel: 0 },
    ability: { name: 'Rift Step', cost: 35, w: .05, a: .1, r: .3, dmg: 34, stg: 20, st: 0, reach: 76, width: 20, lunge: 0, cancel: .1, rift: true }
  },
  hammer: {
    key: 'hammer', name: 'Impact Hammer', col: '#ffcf9e', armorPen: 1, early: .3, kinetic: true, hyper: true,
    blurb: 'Slow kinetic ram. Ignores armour and breaks shields, holds through hits. Every swing is a commitment.',
    light: [
      { w: .38, a: .12, r: .65, dmg: 18, stg: 22, st: 18, reach: 86, width: 36, lunge: 70, cancel: .5 },
      { w: .44, a: .14, r: .75, dmg: 22, stg: 24, st: 20, reach: 88, width: 36, lunge: 80, cancel: .55 }],
    heavy: { w: .80, a: .14, r: .90, dmg: 52, stg: 60, st: 25, aoe: true, radius: 92, offset: 46, lunge: 0, cancel: .6, charge: .8, quake: true },
    dstrike: { w: .12, a: .14, r: .5, dmg: 30, stg: 30, st: 10, reach: 94, width: 40, lunge: 300, cancel: .35 },
    ability: { name: 'Seismic Pulse', cost: 45, w: .6, a: .12, r: .6, dmg: 34, stg: 55, st: 0, aoe: true, radius: 160, offset: 0, lunge: 0, cancel: .4, quake: true }
  }
};

const PISTOL = { name: 'Pulse Pistol', dmg: 9, stg: 14, speed: 950, life: .6, cd: .26, max: 24, finisherAmmo: 4,
  chargeT: .6, overCost: 2, overDmg: 26, overStg: 20, overPoise: .5 }; // no magazine: one small pool, refilled by finishers and stations

// red: true → a big committed attack: its aim locks just before it lands. Every attack shows a red ground zone; get out of it.
const ENEMY_DEFS = {
  swarmer: {
    name: 'Swarmer', r: 11, hp: 34, poise: 14, armor: 0, speed: 150, aggro: 270, leash: 700, xp: 25, light: true, pref: 30, turn: 9, ichor: '#d4b04a',
    attacks: [{ id: 'bite', range: 52, cd: .9, w: .42, a: .12, r: .55, dmg: 11, reach: 34, arc: 1.6, lunge: 330 }]
  },
  stalker: {
    name: 'Stalker', r: 14, hp: 62, poise: 28, armor: 0, speed: 140, aggro: 320, leash: 800, xp: 70, agile: true, pref: 72, turn: 7, ichor: '#a78bd6',
    attacks: [
      { id: 'slash', range: 78, cd: 1.4, steps: [{ w: .5, a: .1, r: .16, dmg: 14, reach: 50, arc: 1.8, lunge: 240 }, { w: .26, a: .1, r: .65, dmg: 14, reach: 50, arc: 1.8, lunge: 240 }] },
      { id: 'pounce', range: 210, min: 120, cd: 3.5, w: .65, a: .26, r: .8, dmg: 16, reach: 30, arc: 1.6, lunge: 640, red: true, track: 6, whiff: 1.1 }],
    phase2: { at: .5, speed: 1.25, label: 'Frenzied', attacks: [
      { id: 'flurry', range: 80, cd: 2.6, steps: [{ w: .45, a: .08, r: .1, dmg: 10, reach: 50, arc: 1.6, lunge: 200 }, { w: .2, a: .08, r: .1, dmg: 10, reach: 50, arc: 1.6, lunge: 200 }, { w: .22, a: .1, r: .75, dmg: 12, reach: 54, arc: 2, lunge: 240 }] }] }
  },
  spitter: {
    name: 'Spitter', r: 13, hp: 36, poise: 14, armor: 0, speed: 95, aggro: 380, leash: 700, xp: 45, light: true, ranged: true, pref: 250, turn: 6, ichor: '#9fd04a',
    attacks: [{ id: 'spit', range: 390, cd: 1.7, w: .65, a: .05, r: .7, dmg: 12, proj: { speed: 240, r: 8, life: 1.7, col: '#b9ea55' } }]
  },
  bulwark: {
    name: 'Bulwark', r: 20, hp: 140, poise: 70, armor: .45, shield: true, speed: 72, aggro: 300, leash: 600, xp: 160, pref: 56, turn: 3.2, ichor: '#e0a040',
    attacks: [
      { id: 'strike', range: 80, cd: 1.7, w: .85, a: .14, r: .75, dmg: 22, reach: 70, arc: 1.6, lunge: 100, track: 3 },
      { id: 'bash', range: 230, min: 100, cd: 4.5, w: .75, a: .42, r: .9, dmg: 18, reach: 28, arc: 1.4, lunge: 560, red: true, track: 3, crash: 2, whiff: .9 }],
    phase2: { at: .45, speed: 1.7, armor: .15, breakShield: true, label: 'Shield shattered', attacks: [
      { id: 'frenzy', range: 88, cd: 2.2, steps: [{ w: .5, a: .12, r: .12, dmg: 14, reach: 64, arc: 1.6, lunge: 160, track: 5 }, { w: .28, a: .12, r: .12, dmg: 14, reach: 64, arc: 1.6, lunge: 160, track: 5 }, { w: .4, a: .14, r: .9, dmg: 20, reach: 70, arc: 1.8, lunge: 220, track: 4 }] }] }
  },
  crusher: {
    name: 'Crusher', r: 28, hp: 240, poise: 120, armor: .3, speed: 80, aggro: 340, leash: 650, xp: 320, pref: 70, turn: 2.6, ichor: '#e07a4a',
    attacks: [
      { id: 'slam', range: 110, cd: 3, w: 1.05, a: .12, r: 1.0, dmg: 30, shape: 'circle', radius: 92, offset: 40, red: true, slam: true, track: 2 },
      { id: 'sweep', range: 96, cd: 1.6, w: .7, a: .16, r: .7, dmg: 20, reach: 96, arc: 2.4, lunge: 70, track: 3 }],
    phase2: { at: .5, speed: 1.35, label: 'Enraged', attacks: [
      { id: 'leap', range: 340, min: 130, cd: 5, w: .95, a: .4, r: 1.1, dmg: 28, red: true, leap: true, radius: 110, wave: { dmg: 14, max: 300, speed: 260 } }] }
  },
  // ── mini-bosses: one guards each area's gate
  mother: {
    name: 'Swarm Mother', r: 26, hp: 380, poise: 140, armor: 0, speed: 70, aggro: 340, leash: 520, xp: 600, mini: true, pref: 130, turn: 3, ichor: '#d4b04a',
    attacks: [
      { id: 'brood', range: 520, cd: 7, w: 1.0, a: .1, r: .7, dmg: 0, summon: { type: 'swarmer', n: 2, cap: 4 } },
      { id: 'spray', range: 360, min: 90, cd: 2.4, w: .7, a: .05, r: .7, dmg: 10, proj: { speed: 240, r: 7, life: 1.7, col: '#d4e04a' }, volley: 3, spread: .34 },
      { id: 'crush', range: 95, cd: 2, w: .75, a: .2, r: .8, dmg: 20, reach: 44, arc: 1.6, lunge: 420, red: true, track: 4, whiff: 1 }],
    phase2: { at: .5, speed: 1.3, label: 'Brood frenzy', attacks: [
      { id: 'burrow', range: 380, min: 120, cd: 5, w: 1.0, a: .45, r: 1.0, dmg: 24, red: true, leap: true, radius: 100, wave: { dmg: 12, max: 260, speed: 250 } },
      { id: 'brood2', range: 600, cd: 6, w: .8, a: .1, r: .6, dmg: 0, summon: { type: 'swarmer', n: 3, cap: 5 } },
      { id: 'spray5', range: 360, min: 90, cd: 3, w: .75, a: .05, r: .7, dmg: 10, proj: { speed: 250, r: 7, life: 1.7, col: '#d4e04a' }, volley: 5, spread: .28 }] }
  },
  captain: {
    name: 'Bulwark Captain', r: 25, hp: 380, poise: 130, armor: .45, shield: true, speed: 72, aggro: 320, leash: 520, xp: 800, mini: true, pref: 62, turn: 3, ichor: '#e0a040',
    attacks: [
      { id: 'cleave', range: 92, cd: 1.8, steps: [{ w: .8, a: .14, r: .2, dmg: 20, reach: 74, arc: 1.6, lunge: 110, track: 3 }, { w: .45, a: .14, r: .8, dmg: 22, reach: 78, arc: 1.8, lunge: 160, track: 3 }] },
      { id: 'charge', range: 270, min: 100, cd: 4, w: .75, a: .45, r: .9, dmg: 20, reach: 30, arc: 1.4, lunge: 600, red: true, track: 3, crash: 2.2, whiff: 1 },
      { id: 'barrage', range: 560, min: 150, cd: 6, w: 1.0, a: .2, r: .8, dmg: 16, rockfall: { n: 4, r: 58, delay: 1.0, spread: 120 } }],
    phase2: { at: .5, speed: 1.6, armor: .15, breakShield: true, label: 'Shield shattered', attacks: [
      { id: 'frenzy', range: 90, cd: 2.2, steps: [{ w: .5, a: .12, r: .12, dmg: 14, reach: 66, arc: 1.6, lunge: 170, track: 5 }, { w: .28, a: .12, r: .12, dmg: 14, reach: 66, arc: 1.6, lunge: 170, track: 5 }, { w: .4, a: .14, r: .9, dmg: 20, reach: 72, arc: 1.8, lunge: 230, track: 4 }] },
      { id: 'quake', range: 125, cd: 4.5, w: .95, a: .12, r: 1, dmg: 24, shape: 'circle', radius: 110, offset: 0, red: true, slam: true, wave: { dmg: 12, max: 300, speed: 250 } }] }
  },
  alpha: {
    name: 'Alpha Crusher', r: 34, hp: 460, poise: 180, armor: .3, speed: 78, aggro: 360, leash: 560, xp: 1000, mini: true, pref: 80, turn: 2.4, ichor: '#e07a4a',
    attacks: [
      { id: 'slam', range: 120, cd: 3, w: 1.05, a: .12, r: 1.0, dmg: 22, shape: 'circle', radius: 86, offset: 40, red: true, slam: true, track: 2 },
      { id: 'sweep', range: 104, cd: 1.6, w: .7, a: .16, r: .7, dmg: 20, reach: 100, arc: 2.6, lunge: 70, track: 3, lockAim: true },
      { id: 'leap', range: 360, min: 140, cd: 5, w: .95, a: .4, r: 1.1, dmg: 28, red: true, leap: true, radius: 110, wave: { dmg: 14, max: 300, speed: 260 } }],
    phase2: { at: .5, speed: 1.3, label: 'Enraged', attacks: [
      { id: 'rockfall', range: 620, cd: 5, w: .9, a: .3, r: .8, dmg: 18, rockfall: { n: 6, r: 60, delay: 1.1, spread: 190 } },
      { id: 'double', range: 120, cd: 4, steps: [{ w: 1.0, a: .12, r: .35, dmg: 22, shape: 'circle', radius: 86, offset: 40, red: true, slam: true, track: 2 }, { w: .7, a: .12, r: 1.1, dmg: 22, shape: 'circle', radius: 86, offset: 40, red: true, slam: true, track: 3 }] }] }
  },
  excavator: { name: 'The Excavator', r: 46, hp: 1450, poise: 170, armor: .3, speed: 92, aggro: 99999, leash: 99999, xp: 3000, turn: 1.7, boss: true, ichor: '#ff9a3c', attacks: [] }
};

// Excavator moveset (see design doc §11)
const EXC = {
  stomp: { id: 'stomp', cd: 3, w: .8, a: .12, r: .85, dmg: 20, red: true, reach: 120, arc: 1.5, track: 2.5, slam: true, kb: 330 },
  sweep: { id: 'sweep', cd: 4, w: .95, a: .3, r: .95, dmg: 18, red: true, reach: 130, arc: 3.7, track: 1.6, sweep: true, kb: 300 },
  slam: { id: 'slam', cd: 5, w: 1.1, a: .12, r: 1.05, dmg: 22, red: true, shape: 'circle', radius: 175, offset: 0, slam: true, kb: 360 },
  charge: { id: 'charge', cd: 6, w: .95, a: 1.3, r: .9, dmg: 21, red: true, special: 'charge' },
  discharge: { id: 'discharge', cd: 11, w: 1.25, a: .05, r: 1.1, dmg: 16, red: true, special: 'discharge' },
  spin: { id: 'spin', cd: 8, w: .75, a: 2.4, r: 1.6, dmg: 13, red: true, special: 'spin' }
};

// Global enemy pacing: slower movement, slower lunges, longer (more readable) wind-ups
const PACE = { move: .75, windup: 1.25, lunge: .8, hp: 1.2 }; // hp: every enemy, mini-boss and the Excavator
for (const d of Object.values(ENEMY_DEFS)) { d.speed *= PACE.move; d.hp = Math.round(d.hp * PACE.hp); for (const k of d.attacks.concat(d.phase2 ? d.phase2.attacks : [])) for (const s of (k.steps || [k])) { s.w *= PACE.windup; if (s.lunge) s.lunge *= PACE.lunge; } }
for (const k of Object.values(EXC)) for (const s of (k.steps || [k])) { s.w *= PACE.windup; if (s.lunge) s.lunge *= PACE.lunge; }

// ── Skill tree. Each mini-boss and the Excavator grants one skill point, spent at the tree (opened after
// the kill, or from any Resonance Station). Three branches; a node needs the one above it in its branch.
const BRANCHES = [
  { id: 'blade', name: 'Blade', blurb: 'The chain and the finisher' },
  { id: 'motion', name: 'Motion', blurb: 'Dodge and counter' },
  { id: 'pistol', name: 'Pistol', blurb: 'Shoot occasionally — make it count' }
];
const PERKS = [
  { id: 'arc', branch: 'blade', tier: 1, name: 'Arc Thrust', desc: 'The last hit of a light chain sends an energy slash forward that hits the enemy behind the first.' },
  { id: 'shatter', branch: 'blade', tier: 2, name: 'Shatter', desc: 'Finishers explode, damaging everything around and pushing it toward broken.' },
  { id: 'leap', branch: 'blade', tier: 3, name: "Executioner's Leap", desc: 'Finish a broken enemy from three times as far: you dash in.' },
  { id: 'frenzy', branch: 'blade', tier: 4, name: 'Frenzy', desc: 'For 5 seconds after a finisher, attack 30% faster and attacks cost no stamina.' },
  { id: 'after', branch: 'motion', tier: 1, name: 'Afterimage', desc: 'Each dodge leaves an echo of you for a second. Enemies may go for it; it bursts when struck.' },
  { id: 'slip', branch: 'motion', tier: 2, name: 'Slipstream', desc: 'A close call slows time for a moment and refunds the dodge’s stamina.' },
  { id: 'echo', branch: 'motion', tier: 3, name: 'Echo Strike', desc: 'Your echo repeats every counter-strike 0.3 seconds later.' },
  { id: 'undertow', branch: 'motion', tier: 4, name: 'Undertow', desc: 'Dodge through a gap in a shockwave ring to send out a ring of your own.' },
  { id: 'overcharge', branch: 'pistol', tier: 1, name: 'Overcharge', desc: 'Hold E to charge a piercing shot (2 rounds) that wrecks poise.' },
  { id: 'ricochet', branch: 'pistol', tier: 2, name: 'Ricochet', desc: 'A shot that interrupts a wind-up refunds its round and bounces to the next enemy.' },
  { id: 'mark', branch: 'pistol', tier: 3, name: 'Mark', desc: 'Shots mark an enemy; your next melee hit on it deals 50% more damage and heavy stagger.' },
  { id: 'deadeye', branch: 'pistol', tier: 4, name: 'Deadeye', desc: 'Shoot during a dodge: time slows and you fire three rounds for the price of one.' }
];
const perkReq = p => PERKS.find(q => q.branch === p.branch && q.tier === p.tier - 1) || null;

// ── Frontier content (tile coordinates)
// Gates seal the way onward until every enemy that spawns in their area is dead; once cleared they stay open.
const AREA_GATES = [
  { region: 'Dust Flats', row: { y: 42, x0: 50, x1: 68 }, label: 'north' },
  { region: 'Relay Outpost Kestrel', col: { x: 84, y0: 16, y1: 32 }, label: 'east' },
  { region: 'Open-Cut Quarry', row: { y: 43, x0: 98, x1: 112 }, label: 'down into the shaft' }
];
const STATIONS = [
  { id: 'crash', name: 'Crash Site', x: 19, y: 72 },
  { id: 'kestrel', name: 'Relay Outpost Kestrel', x: 58, y: 31 },
  { id: 'shaft', name: 'Excavation Shaft', x: 108, y: 54 }
];

const SPAWNS = [
  ['swarmer', 33, 68],
  ['swarmer', 48, 64], ['swarmer', 50, 66], ['swarmer', 52, 63], ['stalker', 61, 55], ['spitter', 64, 62], ['swarmer', 45, 55], ['swarmer', 62, 67], ['mother', 60, 50],
  ['swarmer', 25, 44], ['swarmer', 27, 40],
  ['spitter', 54, 14], ['spitter', 66, 17], ['swarmer', 62, 20], ['swarmer', 64, 21], ['stalker', 68, 30], ['stalker', 74, 20], ['captain', 77, 24], ['swarmer', 48, 24],
  ['alpha', 104, 36], ['stalker', 108, 18], ['stalker', 95, 31], ['swarmer', 96, 24], ['swarmer', 99, 31], ['spitter', 109, 26], ['swarmer', 93, 18], ['swarmer', 95, 21]
];

// ── Story: THE BIG SCORE. You're a claim-jumper after the Excavator's core, a fortune under Halvorsen Deepworks' abandoned dig.
// Vance, a rival salvager, got here first, shot you down on the way in, and talks at you over the radio. His crew doesn't make it.
// RADIO: Vance's lines, keyed by the moment that triggers them (js/story.js). SCENES: last-cams, suit recorders that replay a
// crew member's last moments as a hologram where it happened. RELAY_TEXT/CALL: Kestrel's relay taps Vance's channel.
// ENDING: the confrontation in the Deep Bore and the final choice.
const RADIO = {
  open: ['Morning, claim-jumper. That was a warning shot. It just happened to hit you.', 'The core’s mine. Walk home.'],
  flats: ['Still walking? Coast’s four hundred klicks that way. You’re going the wrong way, by the way.'],
  mother: ['You killed the Mother? Pike was trying to do that for, oh… four seconds. Good kid. Terrible listener.'],
  hammer: ['That’s a Deepworks breaker hammer. Weighs more than you do. Swing it at anything wearing armour.'],
  kestrel: ['You found my camp. Don’t touch the coffee. Actually, drink the coffee. It’s terrible.'],
  captain: ['How’d you get past the Captain? …Don’t tell me. I’ll hate it.'],
  coils: ['Yeah, I pulled the coils. Can’t have you calling for a ride. Nothing personal.'],
  quarry: ['Reyes says hi. …He’s busy. He says hi though.'],
  alpha: ['You saw that one. …Don’t.'], // only if you watched Reyes's last-cam in the quarry
  shaft: ['Going down. If I don’t come back up, the core’s yours. If I do, it’s mine. Fair?', '[static]'],
  boss: ['Hey. Claim-jumper. I’m under the rocks on your left. Don’t look at me. Look at the giant drill.'],
  boss2: ['It vents when it hits the wall! Hit the glowy bit!'],
  boss3: ['Rocks! Why is it always rocks!'],
  bossDeath: ['Get up. Please. I can’t reach the core from here.'],
  taunts: ['That looked like it hurt.', 'Take your time. I’m not.', 'You know you can dodge, right?', 'Still alive? Huh. Persistent.']
};

// Last-cams. Positions are in tiles. Each actor: k (human, or an enemy type), keys [[time, x, y], ...] (a path, held at the ends),
// from/to (when it is on screen; at `to` it is gone), look [[time, actor or null], ...] (null: face where it walks), rise (grows in).
// fx [[time, kind, actor, actor]]: shot, burst, slam, hit, static, door (door: [time, 'door', x, y, width]). lines [[time, speaker, text]].
const SCENES = {
  pike: {
    name: 'Pike’s last-cam', src: 'Suit recorder · Vance’s crew', cam: [59, 57.5], dur: 12,
    actors: {
      pike: { k: 'human', keys: [[0, 54.5, 61], [3, 57, 58.4], [5.5, 58, 57.6]], to: 10.4, look: [[0, null], [5.5, 'mother']] },
      s1: { k: 'swarmer', keys: [[0, 60, 56], [8.8, 60, 56], [10.2, 58.4, 57.4]], look: [[0, 'pike']] },
      s2: { k: 'swarmer', keys: [[0, 61.5, 59], [8.9, 61.5, 59], [10.3, 58.6, 57.9]], look: [[0, 'pike']] },
      s3: { k: 'swarmer', keys: [[0, 58.4, 55], [9, 58.4, 55], [10.3, 57.8, 57.2]], look: [[0, 'pike']] },
      mother: { k: 'mother', keys: [[0, 63, 55.5]], from: 6.2, rise: true, look: [[0, 'pike']] },
      b1: { k: 'swarmer', keys: [[8.8, 62.4, 55], [10.1, 58.2, 57.3]], from: 8.8, look: [[0, 'pike']] },
      b2: { k: 'swarmer', keys: [[8.8, 62.2, 56.4], [10.2, 58.5, 58]], from: 8.8, look: [[0, 'pike']] },
      b3: { k: 'swarmer', keys: [[8.8, 63.4, 56.6], [10.4, 58.9, 57.5]], from: 8.8, look: [[0, 'pike']] }
    },
    fx: [[8.5, 'shot', 'pike', 'mother'], [8.8, 'burst', 'mother'], [10.4, 'burst', 'pike'], [10.6, 'static']],
    lines: [[0.3, 'PIKE', 'Boss, I’m in the nest. These things are tiny. Cute, even.'], [3.2, 'VANCE (radio)', 'Pike. Do not shoot the big one.'],
      [5.6, 'PIKE', 'What big one?'], [7.2, 'PIKE', '…Oh. That big one.'], [9.3, 'PIKE', 'Boss? BOSS—']]
  },
  reyes1: {
    name: 'Reyes’s last-cam · Kestrel', src: 'Suit recorder · Vance’s crew', cam: [75, 28.6], dur: 13.5,
    actors: {
      captain: { k: 'captain', keys: [[0, 77, 27]], look: [[0, 'reyes'], [8.1, 'vance']] },
      reyes: { k: 'human', keys: [[0, 71, 29], [2.4, 73, 28.2], [4.1, 75.2, 27.4], [4.5, 73.2, 28.6], [9.6, 73.2, 28.6], [11.8, 68, 31]], look: [[0, 'captain'], [9.6, null]] },
      vance: { k: 'human', keys: [[0, 70, 30.2], [4.8, 70.6, 30.2], [6.4, 74, 31], [7.8, 79, 28.6], [8.6, 79, 28.6], [10, 76, 31], [12.4, 69, 31.6]], look: [[0, 'captain'], [5, null], [7.8, 'captain'], [8.6, null]] }
    },
    fx: [[4.15, 'slam', 'captain'], [8, 'hit', 'captain']],
    lines: [[0.3, 'REYES', 'It’s just standing there.'], [2, 'VANCE', 'So walk past it.'], [4.6, 'REYES', 'It’s got a shield, Vance!'],
      [6.2, 'VANCE', 'Only on the front! Go round!'], [9.4, 'VANCE', 'Okay. We come back with something heavier.'], [11.4, 'REYES', 'We don’t have anything heavier.']]
  },
  reyes2: {
    name: 'Reyes’s last-cam · the quarry', src: 'Suit recorder · Vance’s crew', cam: [102, 37.5], dur: 11,
    actors: {
      reyes: { k: 'human', keys: [[0, 99, 30.5], [5.4, 102.6, 38.4], [6.4, 103.4, 39.2]], to: 8.7, look: [[0, null], [6.4, 'alpha']] },
      vance: { k: 'human', keys: [[0, 101, 31], [4.2, 104, 40], [5, 104.5, 42.4]], look: [[0, null], [5, 'reyes']] },
      alpha: { k: 'alpha', keys: [[0, 97, 27.5], [5.6, 100.6, 35.4], [6.8, 101.4, 37.2], [7.9, 101.4, 37.2], [8.6, 102.8, 38.8]], look: [[0, 'reyes']] }
    },
    fx: [[6.2, 'door', 103, 41, 3], [8.6, 'slam', 'alpha'], [8.7, 'burst', 'reyes'], [9.2, 'static']],
    lines: [[0.4, 'REYES', 'Door! Get the door!'], [4.4, 'REYES', 'Vance, wait—'], [5.6, 'VANCE', 'I’m sorry.']]
  }
};

// Relay K-7, Kestrel's automated maintenance terminal. Vance pulled its coils; restore them and you tap his channel.
const CALL = ['HALVORSEN: Mr. Vance. You’re late.\nVANCE: Your plateau ate one of my people. I’ll be as late as I like.',
  'HALVORSEN: Bring the core to the lift. My people will meet you.\nVANCE: With my money.\nHALVORSEN: Of course.',
  '[Vance hangs up. Halvorsen’s end of the line stays open.]\nHALVORSEN: When he delivers, clean up the salvager. Then send a team to the Verdant. That core is one of five.'];
const RELAY_TEXT = {
  first: ['RELAY K-7 · COILS REMOVED BY HAND. 0 OF 3 SERVICEABLE.', 'SPARE COILS LOGGED AT: DUST FLATS SUPPLY CACHE · QUARRY TOOL SHED · SHAFT LIFT STATION.'],
  progress: n => [`RELAY K-7 · COIL BANK: ${n} OF 3 SERVICEABLE.\nINSERT REMAINING COILS TO RESTORE UPLINK.`],
  restore: ['COIL BANK: 3 OF 3. UPLINK RESTORING…\nOPEN CHANNEL FOUND: VANCE, PRIVATE. ONE RECORDED CALL. PLAYING.', ...CALL,
    'SURVEY MAP SYNC: COMPLETE.\nMEDICAL LOCKER UNSEALED: 1 INJECTOR DISPENSED.'],
  idle: ['RELAY K-7 · UPLINK ACTIVE. VANCE’S CHANNEL: SILENT.']
};
// Vance is pinned under the rocks at the Deep Bore's north-west edge (tiles)
const VANCE_SPOT = { x: 121, y: 57 };
// The ending: the confrontation after the Excavator falls, the choice, and the end screen
const ENDING = {
  confront: ['[The Excavator crashes down. Its core rolls to your feet. Vance drags himself out of the rubble with his pistol up.]',
    'VANCE: So. Here’s the thing.',
    '[The core cracks. Inside is a sliver of etched metal: a map fragment, one of five. It points into the Verdant.]',
    'VANCE: …He’s paying for all five. Of course he is.'],
  choices: { deal: 'Fifty-fifty', leave: 'Leave him', call: 'Play him the call' },
  reply: {
    deal: ['VANCE: Partners. Don’t make it weird.'],
    leave: ['VANCE: Hey. HEY. I shot you down one time—'],
    call: ['[Halvorsen, from the relay recording] When he delivers, clean up the salvager.', 'VANCE: …Okay. New plan. We rob Halvorsen.']
  },
  open: 'The Excavator Core is in your pack. Inside it is one fifth of a map.',
  deal: 'Vance limps after you to the blast door, already arguing about what fifty-fifty means.',
  leave: 'You left Vance in the Bore. Behind you, his radio crackles: “I’ll find you, claim-jumper.”',
  call: 'Vance played Halvorsen’s call twice. The second time he didn’t say anything at all. Four pieces to go, and then you rob Halvorsen.',
  close: 'The Verdant waits. So does Halvorsen.'
};

const PICKUPS = [
  { id: 'ammo1', kind: 'ammo', n: 12, x: 47, y: 58 },
  { id: 'hammer', kind: 'weapon', w: 'hammer', x: 25, y: 42 },
  { id: 'daggers', kind: 'weapon', w: 'daggers', x: 74, y: 18 },
  { id: 'ammo2', kind: 'ammo', n: 16, x: 66, y: 32 },
  { id: 'inj1', kind: 'injector', x: 123, y: 14 },
  { id: 'inj2', kind: 'injector', x: 64, y: 69 },
  { id: 'vigor1', kind: 'vigor', x: 22, y: 40 },
  { id: 'vigor2', kind: 'vigor', x: 93, y: 15 },
  { id: 'ammo3', kind: 'ammo', n: 16, x: 106, y: 48 },
  { id: 'drum', kind: 'drum', x: 122, y: 12 }, // +8 pulse rounds you can carry
  // last-cams (SCENES): suit recorders from Vance's crew, found before the guardian they show; they can be replayed
  { id: 'cam_pike', kind: 'cam', scene: 'pike', x: 53, y: 66 },
  { id: 'cam_reyes1', kind: 'cam', scene: 'reyes1', x: 67, y: 31 },
  { id: 'cam_reyes2', kind: 'cam', scene: 'reyes2', x: 96, y: 27 },
  // relay coils for Kestrel's relay terminal (js/story.js): one per area along the way
  { id: 'coil1', kind: 'coil', x: 60, y: 70 },
  { id: 'coil2', kind: 'coil', x: 109, y: 25 },
  { id: 'coil3', kind: 'coil', x: 106, y: 49 }
];

// Tutorial markings painted on the ground near the crash site
const SIGNS = [
  { x: 16, y: 78, t: 'WASD move · Space dodge' },
  { x: 22, y: 71, t: 'Click light attack · Right-click heavy (hold to charge)' },
  { x: 32, y: 68, t: 'Red ground shows where attacks land — dodge out of it, not through it' },
  { x: 40, y: 64, t: 'Break poise, then click or F to finish · click right after a dodge to counter · F weapon special · E fire' }
];

const REGIONS = [
  { name: 'Collapsed Hollow', x0: 19, y0: 35, x1: 38, y1: 50, dark: .5 },
  { name: 'Crash Site', x0: 2, y0: 60, x1: 31, y1: 90, dark: 0 },
  { name: 'Dust Flats', x0: 31, y0: 42, x1: 74, y1: 78, dark: 0 },
  { name: 'Relay Outpost Kestrel', x0: 44, y0: 8, x1: 84, y1: 42, dark: 0 },
  { name: 'Open-Cut Quarry', x0: 84, y0: 4, x1: 126, y1: 41, dark: .12 },
  { name: 'The Deep Bore', x0: 117, y0: 48, x1: 150, y1: 82, dark: .5 },
  { name: 'Excavation Shaft', x0: 96, y0: 41, x1: 117, y1: 72, dark: .62 }
];
