'use strict';
// ── The world map: tile grid, collision, line of sight, cached terrain rendering.
// One continuous map: the Frontier (x < VERDANT_X) and, east past the Deep Bore's blast door, the Verdant.
// Tile values: 0 rock (forest in the Verdant) · 1 floor · 2 cracked rock (breakable) · 3 boss fog gate · 4 structure wall · 5 blast door · 6 area gate · 7 bramble (breakable)
// Floor types (f): 1-7 Frontier · 8 moss · 9 mud (shorter dodges) · 10 Thornwell deck · 11 gorge sand · 12 canopy loam · 13 glade grass
const FLOOR_PAL = { 1: [196, 160, 112], 2: [178, 128, 80], 3: [84, 92, 100], 4: [132, 100, 76], 5: [70, 57, 50], 6: [86, 62, 54], 7: [96, 80, 68],
  8: [88, 116, 70], 9: [84, 64, 46], 10: [96, 104, 96], 11: [160, 146, 100], 12: [58, 80, 56], 13: [100, 134, 84] };
const VERDANT_X = 149;

const World = {
  W: 290, H: 92, CH: 16,
  verdant(tx) { return tx >= VERDANT_X; },
  mudAt(px, py) { const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE); return this.get(tx, ty) === 1 && this.f[ty * this.W + tx] === 9; },
  get(x, y) { if (x < 0 || y < 0 || x >= this.W || y >= this.H) return 0; return this.t[y * this.W + x]; },
  isFloorV(v) { return v === 1 || v === 3 || v === 5 || v === 6; },
  wallV(v) { return v === 0 || v === 2 || v === 4 || v === 7; },
  solidAt(x, y) { const v = this.get(x, y); return v === 0 || v === 2 || v === 4 || v === 7 || (v === 3 && G.bossSealed) || (v === 5 && !G.save.bossDead) || (v === 6 && !(G.save.cleared || {})[AREA_GATES[this.gid[y * this.W + x]].region]); },
  solidPx(x, y) { return this.solidAt(Math.floor(x / TILE), Math.floor(y / TILE)); },
  touches(o, v) { // does the circle o touch (or nearly touch) a tile of type v?
    const r = o.r + 3, x0 = Math.floor((o.x - r) / TILE), x1 = Math.floor((o.x + r) / TILE), y0 = Math.floor((o.y - r) / TILE), y1 = Math.floor((o.y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (this.get(tx, ty) === v) return true;
    return false;
  },

  build(broken) {
    const W = this.W, H = this.H;
    this.t = new Uint8Array(W * H); this.f = new Uint8Array(W * H);
    this.decor = []; this.trees = []; this.lamps = []; this.chunks = new Map(); this.breakables = []; this.gate = []; this.exit = [];
    const set = (x, y, v, ft) => { if (x < 1 || y < 1 || x > W - 2 || y > H - 2) return; const i = y * W + x; this.t[i] = v; if (ft) this.f[i] = ft; };
    const circ = (cx, cy, r, ft, amp = 1.8) => {
      for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) {
        const n = (vnoise(x * .45, y * .45) - .5) * amp;
        if (Math.hypot(x + .5 - cx, y + .5 - cy) < r + n) set(x, y, 1, ft);
      }
    };
    const rock = (cx, cy, r) => { for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) if (Math.hypot(x + .5 - cx, y + .5 - cy) < r) set(x, y, 0); };
    const rect = (x0, y0, x1, y1, v, ft) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, v, ft); };
    const path = (pts, w, ft) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s <= L; s += .5) { const k = s / L; circ(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, w / 2, ft, .8); }
      }
    };
    const crack = (id, cx, cy, r, v = 2) => { // v 2: cracked rock · v 7: bramble
      if (broken[id]) return;
      const tiles = [];
      for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const i = y * W + x; if (Math.hypot(x + .5 - cx, y + .5 - cy) < r && this.t[i] === 1) { this.t[i] = v; tiles.push(i); }
      }
      this.breakables.push({ id, tiles, v });
    };
    const pool = (cx, cy, r) => { for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) { const i = y * W + x; if (this.t[i] === 1 && Math.hypot(x + .5 - cx, y + .5 - cy) < r + (vnoise(x * .6, y * .6) - .5) * 1.6) this.f[i] = 9; } };

    // Crash Site
    circ(16, 74, 9, 1); circ(22, 79, 6, 1); circ(11, 80, 5, 1);
    path([[23, 72], [30, 70], [36, 66], [42, 62]], 4, 2);
    // Dust Flats
    circ(50, 62, 11, 2); circ(60, 56, 9, 2); circ(44, 54, 7, 2); circ(62, 66, 6, 2);
    rock(50, 60, 1.6); rock(57, 63, 1.3); rock(55, 54, 1.2); rock(43, 61, 1.1);
    // Collapsed Hollow (secret, sealed by cracked rock)
    path([[40, 52], [34, 48], [30, 45]], 3, 7); circ(26, 42, 5.5, 7);
    // Road north
    path([[58, 48], [59, 42], [61, 36]], 4.5, 2);
    // Relay Outpost Kestrel
    rect(47, 13, 80, 35, 1, 3);
    rect(51, 16, 57, 21, 4); rect(60, 26, 62, 28, 4); rect(51, 27, 54, 30, 4); rect(65, 23, 66, 24, 4);
    rect(70, 15, 78, 23, 4); rect(71, 16, 77, 22, 1, 3); rect(73, 23, 75, 23, 1, 3); // armoury with a door
    // East gate road
    path([[80, 24], [86, 24], [92, 25]], 4, 4);
    // Open-Cut Quarry
    circ(100, 26, 10, 4); circ(108, 19, 7, 4); circ(104, 34, 7, 4); circ(94, 20, 5, 4);
    rock(98, 22, 1.5); rock(104, 29, 1.3); rock(108, 24, 1.2);
    path([[114, 19], [120, 16]], 2.8, 4); circ(123, 14, 3, 4); // hidden nook
    // Excavation Shaft
    path([[104, 38], [105, 46], [107, 52], [110, 57], [114, 61], [118, 63]], 3.4, 5);
    circ(108, 54, 3.2, 5, 1);
    // Service tunnel: the straight way from the Dust Flats to the Deep Bore. Vance blows it halfway (js/story.js), so it stays a dead end.
    path([[66, 64], [100, 64], [112, 62]], 3, 5);
    if (broken.tunnel) this.rubble(rock);
    // The Deep Bore (boss arena) and the way onward
    circ(130, 64, 12, 6, 1.2);
    for (const a of [.85, 2.25, 4.0, 5.4]) { const tx = Math.round(130 + Math.cos(a) * 9), ty = Math.round(64 + Math.sin(a) * 9); rect(tx - 1, ty - 1, tx, ty, 4); }
    path([[141, 64], [148, 64]], 3.4, 6);
    this.buildVerdant(circ, rock, rect, path, crack, pool);

    crack('hollow', 35.5, 48.5, 2.4);
    crack('nook', 118, 17.2, 2.1);
    for (const x of [115, 116]) for (let y = 52; y <= 72; y++) { const i = y * W + x; if (this.t[i] === 1) { this.t[i] = 3; this.gate.push(i); } }
    for (let x = 254; x <= 268; x++) { const i = 61 * W + x; if (this.t[i] === 1) { this.t[i] = 3; this.gate.push(i); } } // the Glade's fog: seals you in with the Gardener
    for (const x of [144, 145]) for (let y = 56; y <= 72; y++) { const i = y * W + x; if (this.t[i] === 1) { this.t[i] = 5; this.exit.push(i); } }
    this.gid = new Int8Array(W * H).fill(-1); this.gateTiles = AREA_GATES.map(() => []);
    AREA_GATES.forEach((gt, k) => {
      const cells = gt.row ? Array.from({ length: gt.row.x1 - gt.row.x0 + 1 }, (_, j) => [gt.row.x0 + j, gt.row.y]) : Array.from({ length: gt.col.y1 - gt.col.y0 + 1 }, (_, j) => [gt.col.x, gt.col.y0 + j]);
      for (const [x, y] of cells) { const i = y * W + x; if (this.t[i] === 1) { this.t[i] = 6; this.gid[i] = k; this.gateTiles[k].push(i); } }
    });

    // Light sources
    for (const [x, y] of [[76, 64], [83, 64], [97, 64], [104, 64], [103, 41], [106.5, 47], [106, 52.5], [110.5, 55], [113, 59.5], [96, 15], [111, 31]]) this.lamps.push({ x: x * TILE, y: y * TILE });
    for (let k = 0; k < 10; k++) { const a = k / 10 * TAU + .3; if (Math.abs(angDiff(a, Math.PI)) < .35 || Math.abs(angDiff(a, 0)) < .35) continue; this.lamps.push({ x: (130 + Math.cos(a) * 10.6) * TILE, y: (64 + Math.sin(a) * 10.6) * TILE }); }
    this.lamps = this.lamps.filter(l => !this.solidPx0(l.x, l.y));

    // Scatter decoration
    const rng = mulberry(1234);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x; if (this.t[i] !== 1) continue;
      const ft = this.f[i], r = rng(), px = (x + .15 + rng() * .7) * TILE, py = (y + .15 + rng() * .7) * TILE;
      const D = k => this.decor.push({ x: px, y: py, k, s: rng() });
      if (ft === 1 || ft === 2) { if (r < .05) D('pebble'); else if (r < .066) D('shrub'); else if (r < .071) D('bone'); else if (r < .075) D('crystal'); }
      else if (ft === 3) { if (r < .04) D('oil'); else if (r < .06) D('bolt'); }
      else if (ft === 4) { if (r < .08) D('pebble'); else if (r < .088) D('crystal'); }
      else if (ft === 5) { if (r < .06) D('pebble'); else if (r < .09) D('crystal'); }
      else if (ft === 7) { if (r < .08) D('crystal'); else if (r < .12) D('pebble'); }
      else if (ft === 6) { if (r < .05) D('debris'); }
      else if (ft === 8 || ft === 11) { if (r < .06) D('fern'); else if (r < .085) D('pebble'); else if (r < .095) D('bloom'); else if (ft === 8 && r < .1) D('glowcap'); }
      else if (ft === 12) { if (r < .07) D('fern'); else if (r < .1) D('root'); else if (r < .14) D('glowcap'); else if (r < .126) D('bloom'); }
      else if (ft === 13) { if (r < .09) D('bloom'); else if (r < .13) D('fern'); }
      else if (ft === 10) { if (r < .03) D('bolt'); else if (r < .05) D('root'); else if (r < .056) D('bloom'); }
    }
  },
  // ── The Verdant: down the Gorge, through Camp Thornwell, across the Canopy Floor to the Glade
  buildVerdant(circ, rock, rect, path, crack, pool) {
    const W = this.W;
    const tree = (cx, cy, r) => { rock(cx, cy, r); this.trees.push({ x: cx * TILE, y: cy * TILE, r: (r + .6) * TILE, s: hash2(cx * 3, cy * 7) }); }; // a solid trunk under a round crown
    const moss = (cx, cy, r) => { for (let y = Math.floor(cy - r - 2); y <= cy + r + 2; y++) for (let x = Math.floor(cx - r - 2); x <= cx + r + 2; x++) { const i = y * W + x; if (this.t[i] === 1 && Math.hypot(x + .5 - cx, y + .5 - cy) < r + (vnoise(x * .5, y * .5) - .5) * 2.2) this.f[i] = 8; } };
    // The Gorge: the plateau's edge drops into the green, sand giving way to moss
    path([[148, 64], [154, 65], [160, 70]], 4.5, 11);
    circ(158, 68, 4.5, 11);
    path([[160, 70], [168, 74], [176, 74], [184, 70], [189, 63], [190, 55], [190, 48]], 5, 8);
    circ(169, 74, 6.5, 8); circ(183, 69, 7, 8); circ(190, 57, 4.5, 8);
    tree(168, 72.5, 1.3); tree(185, 67, 1.2); tree(179, 73, .9);
    pool(172, 76, 2.4); pool(186, 72, 2);
    path([[179, 75], [183, 80], [188, 83]], 2.8, 8); circ(190, 84, 3, 8); // a nook behind brambles
    crack('gorgeNook', 181.2, 77.6, 1.9, 7);
    // Camp Thornwell: Halvorsen's research camp, overrun
    rect(178, 18, 222, 46, 1, 10);
    rect(180, 20, 186, 26, 4); rect(181, 21, 185, 25, 1, 10); rect(183, 26, 183, 26, 1, 10); // barracks, door south
    rect(198, 20, 208, 26, 4); rect(199, 21, 207, 25, 1, 10); rect(203, 26, 204, 26, 1, 10); // lab, door south
    rect(212, 36, 218, 42, 4); rect(213, 37, 217, 41, 1, 10); rect(212, 39, 212, 39, 1, 10); // Hale's command post, door west
    for (const x of [192, 194, 196]) rect(x, 32, x, 33, 4); // the last barricade: crates and plating
    rect(200, 34, 201, 35, 4); rect(205, 31, 206, 31, 4);
    for (const [x, y] of [[180, 44], [221, 19], [178, 31]]) tree(x, y, 1.4); // the forest pushing in at the edges
    pool(210, 30, 1.6);
    for (const [x, y, r] of [[180, 34, 4], [190, 45, 3.5], [207, 30, 3], [220, 22, 3.5], [196, 24, 2.5], [216, 45, 2.6], [186, 21, 2]]) moss(x, y, r); // the forest growing over the deck
    // through the treeline into the canopy
    path([[222, 31], [230, 31]], 5, 12);
    // The Canopy Floor: dark, the trunks as wide as houses
    circ(238, 30, 10, 12); circ(254, 22, 10, 12); circ(252, 42, 11, 12); circ(268, 34, 8, 12); circ(231, 12, 4, 12); // a hidden hollow, north-west
    path([[238, 30], [254, 22], [268, 34], [252, 42], [238, 30]], 5, 12);
    for (const [x, y, r] of [[244, 26, 2.2], [250, 34, 2.6], [258, 28, 1.8], [246, 44, 2], [262, 40, 1.6], [236, 22, 1.4], [256, 16, 1.5], [270, 30, 1.3]]) tree(x, y, r);
    pool(246, 37, 2.4); pool(262, 24, 2); pool(240, 34, 1.6);
    path([[233, 22], [232, 13]], 2.6, 12); crack('canopyNook', 232.6, 18, 1.9, 7); // brambles seal the way to the hollow
    // down to the Glade, where the Gardener waits
    path([[256, 50], [258, 58], [262, 64]], 4.5, 13);
    circ(264, 75, 12, 13, 1.2);
    for (const a of [.6, 2.0, 3.6, 5.2]) { const tx = Math.round(264 + Math.cos(a) * 8.5), ty = Math.round(75 + Math.sin(a) * 8.5); tree(tx + .5, ty + .5, 1.1); }
    // light: Thornwell's floodlights
    for (const [x, y] of [[188, 30], [210, 44], [196, 19], [219, 28], [186, 40]]) this.lamps.push({ x: x * TILE, y: y * TILE });
  },
  TUNNEL_BOMB: { x: 89, y: 64 },
  rubble(rock) { const B = this.TUNNEL_BOMB; rock(B.x + .5, B.y + .5, 2.6); },
  collapse() { // the bomb goes off: rock fills the tunnel around it
    const W = this.W, B = this.TUNNEL_BOMB;
    for (let y = B.y - 4; y <= B.y + 4; y++) for (let x = B.x - 4; x <= B.x + 4; x++) if (Math.hypot(x + .5 - B.x - .5, y + .5 - B.y - .5) < 2.6) this.t[y * W + x] = 0;
    for (let k = 0; k < 14; k++) this.decor.push({ x: (B.x + .5 + rand(-4, 4)) * TILE, y: (B.y + .5 + rand(-1.5, 1.5)) * TILE, k: 'debris', s: Math.random() });
    this.chunks.clear();
  },
  // brambles that grow for a while (a Thornback's trail, the Gardener's overgrowth), cut like any other, then wither
  tempBrambles(idxs, dur) {
    const p = G.player, placed = [];
    for (const i of idxs) { const x = i % this.W, y = (i / this.W) | 0; if (this.t[i] !== 1 || (p && Math.hypot(T2P(x) - p.x, T2P(y) - p.y) < p.r + 26)) continue; this.t[i] = 7; placed.push(i); }
    if (!placed.length) return;
    this.tmpN = (this.tmpN || 0) + 1; this.breakables.push({ id: 'tmp' + this.tmpN, tiles: placed, v: 7, temp: true, until: G.time + dur }); this.chunks.clear();
  },
  tickTemp(now) {
    let any = false;
    for (const b of this.breakables) if (b.temp && now >= b.until) { any = true; for (const j of b.tiles) if (this.t[j] === 7) this.t[j] = 1; }
    if (any) { this.breakables = this.breakables.filter(b => !(b.temp && now >= b.until)); this.chunks.clear(); }
  },
  clearTemp() { for (const b of this.breakables) if (b.temp) b.until = -1; this.tickTemp(0); },
  solidPx0(x, y) { const v = this.get(Math.floor(x / TILE), Math.floor(y / TILE)); return this.wallV(v); },

  breakAt(tx, ty) {
    const i = ty * this.W + tx, b = this.breakables.find(b => b.tiles.includes(i));
    if (!b) return null;
    for (const j of b.tiles) this.t[j] = 1;
    this.breakables = this.breakables.filter(x => x !== b);
    this.chunks.clear();
    return b;
  },

  los(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 12);
    for (let i = 1; i < n; i++) if (this.solidPx(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)) return false;
    return true;
  },

  // Push a circle {x,y,r} out of solid tiles. Returns true if it touched anything.
  collide(o) {
    let hit = false; const r = o.r;
    for (let it = 0; it < 2; it++) {
      const x0 = Math.floor((o.x - r) / TILE), x1 = Math.floor((o.x + r) / TILE), y0 = Math.floor((o.y - r) / TILE), y1 = Math.floor((o.y + r) / TILE);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (!this.solidAt(tx, ty)) continue;
        const L = tx * TILE, T = ty * TILE, nx = clamp(o.x, L, L + TILE), ny = clamp(o.y, T, T + TILE);
        const dx = o.x - nx, dy = o.y - ny, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        hit = true;
        if (d2 > 1e-4) { const d = Math.sqrt(d2); o.x += dx / d * (r - d); o.y += dy / d * (r - d); }
        else {
          const pl = o.x - L, pr = L + TILE - o.x, pt = o.y - T, pb = T + TILE - o.y, m = Math.min(pl, pr, pt, pb);
          if (m === pl) o.x = L - r; else if (m === pr) o.x = L + TILE + r; else if (m === pt) o.y = T - r; else o.y = T + TILE + r;
        }
      }
    }
    return hit;
  },
  move(o, dx, dy) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 8)); let hit = false;
    for (let i = 0; i < n; i++) { o.x += dx / n; o.y += dy / n; if (this.collide(o)) hit = true; }
    return hit;
  },

  // ── Rendering
  draw(g, x0, y0, w, h) {
    const S = this.CH * TILE;
    for (let cy = Math.floor(y0 / S); cy <= Math.floor((y0 + h) / S); cy++) for (let cx = Math.floor(x0 / S); cx <= Math.floor((x0 + w) / S); cx++) {
      if (cx < 0 || cy < 0 || cx * S >= this.W * TILE || cy * S >= this.H * TILE) continue;
      const key = cx + ',' + cy; let c = this.chunks.get(key);
      if (!c) { c = this.renderChunk(cx, cy); this.chunks.set(key, c); if (this.chunks.size > 40) this.chunks.delete(this.chunks.keys().next().value); }
      g.drawImage(c, cx * S, cy * S, S + .6, S + .6);
    }
  },
  renderChunk(cx, cy) {
    const S = this.CH * TILE, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d'), x0 = cx * this.CH, y0 = cy * this.CH;
    for (let ty = y0; ty < y0 + this.CH; ty++) for (let tx = x0; tx < x0 + this.CH; tx++) {
      const px = (tx - x0) * TILE, py = (ty - y0) * TILE, v = this.get(tx, ty);
      if (this.isFloorV(v)) this.drawFloor(g, tx, ty, px, py); else this.drawWall(g, tx, ty, px, py, v);
    }
    const L = x0 * TILE - 30, T = y0 * TILE - 30;
    for (const d of this.decor) if (d.x > L && d.x < L + S + 60 && d.y > T && d.y < T + S + 60) { g.save(); g.translate(d.x - x0 * TILE, d.y - y0 * TILE); this.drawDecor(g, d); g.restore(); }
    for (const tr of this.trees) if (tr.x + tr.r > x0 * TILE && tr.x - tr.r < x0 * TILE + S && tr.y + tr.r > y0 * TILE && tr.y - tr.r < y0 * TILE + S) { g.save(); g.translate(tr.x - x0 * TILE, tr.y - y0 * TILE); this.drawCrown(g, tr); g.restore(); }
    return c;
  },
  drawFloor(g, tx, ty, px, py) {
    const ft = this.f[ty * this.W + tx] || 2, P = FLOOR_PAL[ft], h = hash2(tx, ty);
    const n = (vnoise(tx / 5, ty / 5) - .5) * 26 + (h - .5) * 8;
    g.fillStyle = rgb(P[0] + n, P[1] + n * .9, P[2] + n * .8); g.fillRect(px, py, TILE, TILE);
    if (ft === 3) {
      g.fillStyle = 'rgba(0,0,0,.22)';
      if (tx % 3 === 0) g.fillRect(px, py, 1.5, TILE);
      if (ty % 2 === 0) g.fillRect(px, py, TILE, 1.5);
      g.fillStyle = 'rgba(255,255,255,.08)'; if (tx % 3 === 0 && ty % 2 === 0) { g.fillRect(px + 4, py + 4, 2, 2); g.fillRect(px + 26, py + 4, 2, 2); }
      if (h < .12) { g.fillStyle = 'rgba(214,132,47,.35)'; g.fillRect(px, py + 13, TILE, 6); }
    } else if (ft === 9) { // mud: wet and dark, with puddles catching the light
      g.fillStyle = 'rgba(20,12,8,.22)'; g.fillRect(px + hash2(tx * 3, ty) * 24, py + hash2(tx, ty * 3) * 24, 7, 4);
      if (h < .5) { g.fillStyle = 'rgba(60,44,34,.9)'; g.beginPath(); g.ellipse(px + 6 + h * 36, py + 8 + h * 30, 7 + h * 6, 3.5, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(210,200,180,.22)'; g.beginPath(); g.ellipse(px + 4 + h * 36, py + 7 + h * 30, 4, 1.2, 0, 0, TAU); g.fill(); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.f[(ty + dy) * this.W + tx + dx] !== 9) { g.fillStyle = 'rgba(70,96,56,.35)'; g.fillRect(px + (dx > 0 ? TILE - 4 : 0), py + (dy > 0 ? TILE - 4 : 0), dx ? 4 : TILE, dy ? 4 : TILE); } // grassy rim
    } else if (ft === 10) { // Thornwell's deck plates, moss in the seams
      g.fillStyle = 'rgba(0,0,0,.2)'; if (tx % 3 === 0) g.fillRect(px, py, 1.5, TILE); if (ty % 2 === 0) g.fillRect(px, py, TILE, 1.5);
      if (h < .25) { g.fillStyle = 'rgba(90,140,70,.4)'; g.fillRect(px, py + (h * 100 % TILE), TILE, 2); }
    } else if (ft === 6) {
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1;
      for (let k = 4; k < TILE; k += 8) { g.beginPath(); g.moveTo(px + k, py); g.lineTo(px + k, py + TILE); g.stroke(); }
      const d = Math.hypot(tx + .5 - 130, ty + .5 - 64);
      if (Math.abs(d - 6) < .5 || Math.abs(d - 3) < .5) { g.fillStyle = 'rgba(255,150,70,.12)'; g.fillRect(px, py, TILE, TILE); }
    } else {
      for (let k = 0; k < 5; k++) {
        const a = hash2(tx * 7 + k, ty * 13 - k), b = hash2(tx * 11 - k, ty * 5 + k * 3);
        g.fillStyle = k % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,240,210,.10)';
        g.fillRect(px + a * 30, py + b * 30, 1.5 + (k % 3), 1.5);
      }
    }
    const up = this.get(tx, ty - 1), lf = this.get(tx - 1, ty), rt = this.get(tx + 1, ty);
    if (this.wallV(up)) { const gr = g.createLinearGradient(0, py, 0, py + 16); gr.addColorStop(0, 'rgba(10,5,4,.45)'); gr.addColorStop(1, 'rgba(10,5,4,0)'); g.fillStyle = gr; g.fillRect(px, py, TILE, 16); }
    if (this.wallV(lf)) { g.fillStyle = 'rgba(10,5,4,.18)'; g.fillRect(px, py, 6, TILE); }
    if (this.wallV(rt)) { g.fillStyle = 'rgba(10,5,4,.12)'; g.fillRect(px + TILE - 5, py, 5, TILE); }
  },
  drawWall(g, tx, ty, px, py, v) {
    if (v === 7) return this.drawBramble(g, tx, ty, px, py);
    if (v === 0 && this.verdant(tx)) return this.drawForest(g, tx, ty, px, py);
    const metal = v === 4, cracked = v === 2, below = this.get(tx, ty + 1), face = this.isFloorV(below);
    let deep = true;
    for (let dy = -1; dy <= 1 && deep; dy++) for (let dx = -1; dx <= 1; dx++) if (this.isFloorV(this.get(tx + dx, ty + dy))) { deep = false; break; }
    const h = hash2(tx, ty), n = (vnoise(tx / 4, ty / 4) - .5) * 14;
    g.fillStyle = metal ? rgb(40 + n, 46 + n, 54 + n) : deep ? rgb(28 + n * .5, 20 + n * .5, 18 + n * .5) : rgb(52 + n, 37 + n, 30 + n);
    g.fillRect(px, py, TILE, TILE);
    if (!deep && !metal) { g.fillStyle = 'rgba(255,220,180,.05)'; g.fillRect(px + h * 18, py + 4 + h * 10, 9, 5); }
    if (metal && !deep) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(px + 3, py + 3, TILE - 6, 2); }
    if (face) {
      const fh = 20, fy = py + TILE - fh;
      g.fillStyle = metal ? rgb(72 + n, 82 + n, 92 + n) : cracked ? rgb(128 + n, 96 + n, 72 + n) : rgb(106 + n, 72 + n, 52 + n);
      g.fillRect(px, fy, TILE, fh);
      g.fillStyle = 'rgba(255,225,190,.16)'; g.fillRect(px, fy, TILE, 2);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(px, fy + 7, TILE, 2); g.fillRect(px, fy + 14, TILE, 1.5);
      if (metal) { g.fillStyle = '#d8842f'; g.fillRect(px, fy + 10, TILE, 3); }
    }
    for (const [dx, dy, x, y, w, hh] of [[0, -1, 0, 0, TILE, 2], [-1, 0, 0, 0, 2, TILE], [1, 0, TILE - 2, 0, 2, TILE]]) {
      if (this.isFloorV(this.get(tx + dx, ty + dy))) { g.fillStyle = 'rgba(255,220,180,.14)'; g.fillRect(px + x, py + y, w, hh); }
    }
    if (cracked) {
      g.strokeStyle = 'rgba(30,16,10,.8)'; g.lineWidth = 1.6; g.beginPath();
      g.moveTo(px + 4 + h * 6, py + 6); g.lineTo(px + 14, py + 15); g.lineTo(px + 10, py + 22); g.lineTo(px + 18, py + 30);
      g.moveTo(px + 14, py + 15); g.lineTo(px + 26, py + 12 + h * 6); g.stroke();
      g.strokeStyle = 'rgba(255,230,200,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(px + 15, py + 16); g.lineTo(px + 27, py + 13 + h * 6); g.stroke();
    }
  },
  // the Verdant's walls are forest: dark canopy, leaf clusters at the edges, trunks where it meets the ground
  drawForest(g, tx, ty, px, py) {
    const below = this.get(tx, ty + 1), face = this.isFloorV(below), h = hash2(tx, ty), n = (vnoise(tx / 4, ty / 4) - .5) * 12;
    let deep = true;
    for (let dy = -1; dy <= 1 && deep; dy++) for (let dx = -1; dx <= 1; dx++) if (this.isFloorV(this.get(tx + dx, ty + dy))) { deep = false; break; }
    g.fillStyle = deep ? rgb(14 + n * .4, 26 + n * .6, 20 + n * .4) : rgb(24 + n, 44 + n, 30 + n); g.fillRect(px, py, TILE, TILE);
    if (!deep) for (let k = 0; k < 4; k++) { // leaf clusters
      const a = hash2(tx * 5 + k, ty * 3 - k), b = hash2(tx * 3 - k, ty * 7 + k);
      g.fillStyle = k % 2 ? 'rgba(70,120,70,.45)' : 'rgba(20,40,26,.6)'; g.beginPath(); g.arc(px + a * TILE, py + b * TILE, 6 + a * 6, 0, TAU); g.fill();
    }
    if (face) {
      const fh = 18, fy = py + TILE - fh;
      g.fillStyle = rgb(62 + n, 46 + n, 36 + n); g.fillRect(px, fy, TILE, fh); // bark
      g.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 3 + h * 6; k < TILE; k += 7) g.fillRect(px + k, fy + 2, 1.5, fh - 2);
      g.fillStyle = 'rgba(110,160,90,.55)'; g.fillRect(px, fy, TILE, 3); // moss lip
      g.fillStyle = 'rgba(40,70,40,.8)'; for (let k = 0; k < 3; k++) { const a = hash2(tx + k * 9, ty); g.beginPath(); g.arc(px + a * TILE, fy, 4 + a * 3, 0, TAU); g.fill(); }
    }
  },
  drawCrown(g, tr) { // a tree seen from above: shadow, layered leaf clumps, light on the upper left
    const R = tr.r, s = tr.s;
    g.fillStyle = 'rgba(6,14,8,.35)'; g.beginPath(); g.ellipse(R * .12, R * .2, R, R * .92, 0, 0, TAU); g.fill();
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + s * 6, d = R * (.45 + .1 * Math.sin(k * 2.3 + s)), rr = R * (.42 + .08 * Math.cos(k * 1.7)); g.fillStyle = k % 2 ? '#24452c' : '#2c5234'; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, rr, 0, TAU); g.fill(); }
    g.fillStyle = '#356140'; g.beginPath(); g.arc(-R * .1, -R * .12, R * .55, 0, TAU); g.fill();
    for (let k = 0; k < 6; k++) { const a = -2.4 + k * .35 + s, d = R * (.3 + .25 * ((k * 37 % 10) / 10)); g.fillStyle = 'rgba(120,170,100,.28)'; g.beginPath(); g.arc(Math.cos(a) * d - R * .1, Math.sin(a) * d - R * .12, R * .16, 0, TAU); g.fill(); }
    g.strokeStyle = 'rgba(10,22,12,.5)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, R * .98, 0, TAU); g.stroke();
  },
  drawBramble(g, tx, ty, px, py) {
    const h = hash2(tx, ty), face = this.isFloorV(this.get(tx, ty + 1));
    g.fillStyle = 'rgba(30,46,26,1)'; g.fillRect(px, py, TILE, TILE);
    g.strokeStyle = '#4a3a24'; g.lineWidth = 2.2; g.beginPath();
    for (let k = 0; k < 5; k++) { const a = hash2(tx * 7 + k, ty * 5 - k), b = hash2(tx * 3 - k, ty * 11 + k); g.moveTo(px + a * TILE, py + TILE); g.quadraticCurveTo(px + b * TILE, py + TILE / 2, px + (a + b) / 2 * TILE, py + 2); }
    g.stroke();
    g.strokeStyle = '#7a5a34'; g.lineWidth = 1.2; g.beginPath(); // thorns
    for (let k = 0; k < 8; k++) { const x = px + hash2(tx + k, ty * 2) * TILE, y = py + hash2(tx * 2, ty + k) * TILE, a = h * 6 + k; g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); }
    g.stroke();
    g.fillStyle = 'rgba(90,140,70,.55)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(px + hash2(tx * 9 + k, ty) * TILE, py + hash2(tx, ty * 9 + k) * TILE, 3, 0, TAU); g.fill(); }
    if (face) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(px, py + TILE - 4, TILE, 4); }
  },
  drawDecor(g, d) {
    const s = d.s;
    switch (d.k) {
      case 'pebble': g.fillStyle = 'rgba(50,32,22,.55)'; g.beginPath(); g.ellipse(1, 2, 3 + s * 3, 2 + s * 2, s, 0, TAU); g.fill(); g.fillStyle = 'rgba(230,200,160,.35)'; g.beginPath(); g.ellipse(0, 0, 2 + s * 2, 1.5 + s, s, 0, TAU); g.fill(); break;
      case 'shrub': g.strokeStyle = '#6b4a2c'; g.lineWidth = 1.3; g.beginPath(); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU + s; g.moveTo(0, 0); g.lineTo(Math.cos(a) * (6 + s * 5), Math.sin(a) * (5 + s * 4)); } g.stroke(); break;
      case 'bone': g.strokeStyle = 'rgba(236,224,200,.8)'; g.lineWidth = 2; g.beginPath(); for (let k = 0; k < 4; k++) { g.moveTo(-6 + k * 4, -5); g.quadraticCurveTo(-4 + k * 4, 0, -6 + k * 4, 5); } g.moveTo(-8, 0); g.lineTo(8, 0); g.stroke(); break;
      case 'crystal': {
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, 18); gr.addColorStop(0, 'rgba(95,242,214,.3)'); gr.addColorStop(1, 'rgba(95,242,214,0)'); g.fillStyle = gr; g.fillRect(-18, -18, 36, 36);
        for (let k = 0; k < 3; k++) { const a = -1.6 + (k - 1) * .5 + s * .3, L = 7 + k * 2 + s * 4; g.fillStyle = k === 1 ? '#8ff7e6' : '#2aa593'; g.beginPath(); g.moveTo(Math.cos(a - 1.6) * 2.5, Math.sin(a - 1.6) * 2.5); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(Math.cos(a + 1.6) * 2.5, Math.sin(a + 1.6) * 2.5); g.fill(); }
        break; }
      case 'oil': g.fillStyle = 'rgba(15,12,14,.35)'; g.beginPath(); g.ellipse(0, 0, 8 + s * 8, 5 + s * 4, s * 3, 0, TAU); g.fill(); break;
      case 'bolt': g.fillStyle = '#7a8590'; g.fillRect(-3, -3, 6, 6); g.fillStyle = '#3a4048'; g.fillRect(-1, -1, 2, 2); break;
      case 'fern': g.strokeStyle = s > .5 ? '#5f8f4a' : '#4c7a3c'; g.lineWidth = 1.6; g.beginPath(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * .45 + s * .2, L = 8 + s * 5; g.moveTo(0, 2); g.quadraticCurveTo(Math.cos(a) * L * .5, Math.sin(a) * L * .5 - 2, Math.cos(a) * L, Math.sin(a) * L + 2); } g.stroke(); break;
      case 'root': g.strokeStyle = 'rgba(70,52,36,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-12, -2 + s * 4); g.quadraticCurveTo(-2, -6, 4, 0); g.quadraticCurveTo(9, 4, 14, 1 - s * 3); g.stroke(); break;
      case 'bloom': for (let k = 0; k < 3; k++) { const x = (hash2(k, s * 99) - .5) * 10, y = (hash2(s * 77, k) - .5) * 8; g.fillStyle = 'rgba(240,236,224,.9)'; g.beginPath(); g.arc(x, y, 1.8, 0, TAU); g.fill(); g.fillStyle = '#e8c860'; g.fillRect(x - .5, y - .5, 1, 1); } break;
      case 'glowcap': {
        const gr = g.createRadialGradient(0, -2, 0, 0, -2, 16); gr.addColorStop(0, 'rgba(150,120,255,.35)'); gr.addColorStop(1, 'rgba(150,120,255,0)'); g.fillStyle = gr; g.fillRect(-16, -18, 32, 32);
        for (let k = 0; k < 3; k++) { const x = (k - 1) * 4 + s * 2, hh = 4 + k % 2 * 3; g.fillStyle = '#d8d0c0'; g.fillRect(x - .7, -hh, 1.4, hh); g.fillStyle = k === 1 ? '#c8b0ff' : '#9a7ff0'; g.beginPath(); g.ellipse(x, -hh, 3, 1.8, 0, Math.PI, TAU); g.fill(); }
        break; }
      case 'debris': g.fillStyle = '#6e5246'; g.beginPath(); g.moveTo(-6, -2); g.lineTo(5 + s * 4, -4); g.lineTo(3, 4); g.fill(); g.fillStyle = 'rgba(255,200,150,.2)'; g.fillRect(-4, -3, 6, 1.5); break;
    }
  }
};
