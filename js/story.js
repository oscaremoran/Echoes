'use strict';
// ── Story: no other people, only the wreckage they left. Logs (data.js LOGS) play back when you read them;
// Kestrel's relay terminal (RELAY_TEXT) is the one lead: bring it three coils and it reaches Camp Thornwell.
// State lives in G.save: read (log ids you've read) and q:
//   relay — 'active' once you've read the terminal or carry a coil, 'done' once the uplink is restored
//   coils — relay coils carried
const RELAY = { x: 61, y: 33, name: 'Relay K-7', role: 'Kestrel maintenance terminal' };

const Story = {
  q() { const S = G.save; return S.q || (S.q = {}); },
  read() { const S = G.save; return S.read || (S.read = {}); },
  // a log only exists once its condition is met (the Excavator's black box after it falls)
  avail(k) { const L = k.kind === 'log' && LOGS[k.log]; return !L || !L.after || !!G.save[L.after]; },
  near(p) { return Math.hypot(p.x - T2P(RELAY.x), p.y - T2P(RELAY.y)) < 48 ? RELAY : null; },

  readLog(k) {
    const L = LOGS[k.log], R = this.read(), first = !R[k.log];
    R[k.log] = true;
    UI.reader(L, () => {
      if (first && L.reward === 'drum') { G.save.ammoBonus = (G.save.ammoBonus || 0) + 8; G.toast('Pulse rounds you can carry: +8', 3); Sfx.play('pickup'); }
      if (first) { const n = this.count(); G.toast(`Log ${n.read} of ${n.all} recovered — re-read them from the pause menu`, 2.6); }
      G.persist();
    });
  },
  count() { const all = Object.keys(LOGS).length, R = this.read(); return { read: Object.keys(LOGS).filter(id => R[id]).length, all }; },

  // the relay terminal: what it says depends on where the lead stands
  useTerminal() {
    const q = this.q(), S = G.save; let screens, after = null;
    if (q.relay === 'done') screens = S.bossDead && !q.alerted ? (q.alerted = true, RELAY_TEXT.afterBoss) : RELAY_TEXT.idle;
    else if ((q.coils || 0) >= 3) { q.relay = 'done'; S.maxInj++; S.inj++; screens = RELAY_TEXT.restore; after = () => this.revealAll(); }
    else if (!q.relay) { q.relay = 'active'; screens = RELAY_TEXT.first.concat(q.coils ? RELAY_TEXT.progress(q.coils) : []); }
    else screens = RELAY_TEXT.progress(q.coils || 0);
    UI.dialog(RELAY, screens, () => { G.persist(); if (after) after(); });
  },
  revealAll() { // the restored uplink syncs the old survey: the whole map
    const W = World.W; for (let i = 0; i < G.seen.length; i++) { const v = World.t[i]; if (v !== 0 || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => World.isFloorV(World.t[i + dx + dy * W]))) G.seen[i] = 1; }
    G.persist(); G.toast('Survey map synced — your map is complete (M)', 3.5); Sfx.play('station');
  },
  onPickup(k) {
    const q = this.q();
    if (k.kind === 'coil') { q.coils = (q.coils || 0) + 1; if (!q.relay) q.relay = 'active'; G.toast(`Relay coil ${q.coils} of 3 — Kestrel’s relay terminal needs these`, 3.5); }
  },

  // ── leads (HUD tracker, pause menu) and the ending
  leads() {
    const q = this.q(), out = [];
    if (q.relay === 'active') out.push(['The Last Signal', (q.coils || 0) >= 3 ? 'Bring the coils to Kestrel’s relay terminal' : `Find relay coils · ${q.coils || 0}/3`]);
    return out;
  },
  done() {
    const q = this.q(), n = this.count(), out = [];
    if (q.relay === 'done') out.push('The Last Signal — Kestrel’s relay reached Camp Thornwell');
    out.push(`Logs recovered — ${n.read} of ${n.all}`);
    return out;
  },
  endingHTML() {
    const q = this.q(), n = this.count(), p = [ENDING.open, q.relay === 'done' ? ENDING.relay : ENDING.noRelay];
    if (n.read === n.all) p.push(ENDING.allLogs);
    p.push(ENDING.close);
    return p.map(t => `<p>${t}</p>`).join('');
  },
  hasNews() { const q = this.q(); return !q.relay || (q.relay === 'active' && (q.coils || 0) >= 3) || (q.relay === 'done' && G.save.bossDead && !q.alerted); },

  // ── drawing: the relay terminal and the wrecks that hold logs
  draw(g, vis) {
    const t = G.time, x = T2P(RELAY.x), y = T2P(RELAY.y), q = this.q();
    if (vis({ x, y }, 80)) {
      G.itemGlow(g, x, y, y - 8, q.relay === 'done' ? '95,242,214' : '255,140,110', !!this.near(G.player), 0);
      g.fillStyle = '#4a525a'; g.fillRect(x - 13, y - 22, 26, 30); g.fillStyle = '#2b3036'; g.fillRect(x - 10, y - 19, 20, 13);
      const on = q.relay === 'done', blink = Math.sin(t * 6) > 0;
      g.fillStyle = on ? '#5ff2d6' : blink ? '#ff6b5a' : '#5a2a26'; g.fillRect(x - 8, y - 17, 16, 9);
      g.fillStyle = '#d8842f'; g.fillRect(x - 13, y - 2, 26, 3);
      g.strokeStyle = '#8a929a'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 9, y - 22); g.lineTo(x + 9, y - 44); g.stroke();
      if (on) { g.strokeStyle = `rgba(95,242,214,${.4 + .4 * Math.sin(t * 4)})`; g.beginPath(); g.arc(x + 9, y - 44, 6 + (t * 12) % 10, -2.4, -.7); g.stroke(); }
      if (this.hasNews() && Math.hypot(G.player.x - x, G.player.y - y) < 260) { const b = Math.sin(t * 5) * 2; g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(x, y - 50 + b); g.lineTo(x + 5, y - 58 + b); g.lineTo(x - 5, y - 58 + b); g.fill(); }
    }
  },
  drawWreck(g, k, x, y) { // one log source, drawn as the machine that holds it; unread ones blink
    const L = LOGS[k.log], unread = !this.read()[k.log], blink = Math.sin(G.time * 5 + k.x) > 0;
    g.save(); g.translate(x, y);
    switch (L.style) {
      case 'drone': g.rotate(.5); g.fillStyle = '#6c737a'; g.beginPath(); g.ellipse(0, 0, 13, 8, 0, 0, TAU); g.fill(); g.fillStyle = '#3a3f45'; for (const s of [-1, 1]) g.fillRect(-16, s * 7 - 1.5, 32, 3); g.fillStyle = '#d8842f'; g.fillRect(-4, -3, 8, 6); break;
      case 'recorder': g.fillStyle = '#c9c2b4'; g.beginPath(); g.arc(0, 0, 9, Math.PI, 0); g.fill(); g.fillStyle = '#21a594'; g.fillRect(-9, -1, 18, 3); g.fillStyle = '#3a3330'; g.fillRect(-9, 2, 18, 3); break;
      case 'terminal': g.fillStyle = '#4a525a'; g.fillRect(-10, -16, 20, 22); g.fillStyle = '#2b3036'; g.fillRect(-7, -13, 14, 9); break;
      case 'beacon': g.fillStyle = '#3d3632'; g.fillRect(-3, -18, 6, 22); g.fillStyle = '#d8842f'; g.beginPath(); g.arc(0, -20, 5, 0, TAU); g.fill(); break;
      case 'pod': g.fillStyle = '#8a8478'; g.fillRect(-8, -6, 16, 12); g.fillStyle = '#21a594'; g.fillRect(-5, -3, 10, 6); break;
      default: g.fillStyle = '#d8842f'; g.fillRect(-9, -7, 18, 13); g.fillStyle = '#2a1d17'; g.fillRect(-9, -2, 18, 3); // black box
    }
    g.restore();
    if (unread) { const ly = y - (L.style === 'beacon' ? 32 : 22) + (blink ? -2 : 0); g.font = '700 14px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffd27a'; g.fillText('!', x, ly); } // unread: a bobbing mark
  }
};
