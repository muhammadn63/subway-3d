// How trains are drawn between updates. Every train carries one itinerary: the stops it has yet to serve, in order.
// It drives towards the first of them, stops there, and only then moves on to the next, so the drawing and the
// panels can never disagree. Arrival times are always the MTA's; only the drawing bends to fit.
const CELL = 24, key = (x, z) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);

// who is where, to stop trains running through each other
export class Space {
  constructor(net) { this.net = net; this.cells = new Map(); this.h = { k: 0 }; }
  clear() { this.cells.clear(); }
  add(o) { const k = key(o.x, o.z), l = this.cells.get(k); l ? l.push(o) : this.cells.set(k, [o]); return k; }
  body(t) { const h = this.h; h.k = t.h.k; t.cells = []; for (let q = 5; q < t.L; q += 10) { this.net.at(t.shape, t.s - q, h); t.cells.push(this.add({ t, q, x: h.x - h.dz * h.w, z: h.z + h.dx * h.w, y: h.raw, dx: h.dx, dz: h.dz })); } }
  lift(t) { for (const k of t.cells || []) { const l = this.cells.get(k); if (!l) continue; const m = l.filter(o => o.t !== t); m.length ? this.cells.set(k, m) : this.cells.delete(k); } t.cells = null; }
  // anything belonging to another train at this point? r: how far along the track still counts
  at(t, x, z, y, dx, dz, r, want) {
    const a = Math.floor(x / CELL), b = Math.floor(z / CELL);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = this.cells.get((a + i) * 100003 + b + j); if (l) for (const o of l) { if (o.t === t || Math.abs(o.y - y) > 3.7 || want && !want(o)) continue; const rx = x - o.x, rz = z - o.z, along = Math.abs(rx * o.dx + rz * o.dz), sin = Math.abs(dx * o.dz - dz * o.dx); if (along < r + sin * 1.6 && Math.abs(rz * o.dx - rx * o.dz) < 2 + sin * 2.2) return o; } }
    return null;
  }
  clash(t) { const h = this.h; h.k = t.h.k; for (let q = 4; q < t.L; q += 8) { this.net.at(t.shape, t.s - q, h); const o = this.at(t, h.x - h.dz * h.w, h.z + h.dx * h.w, h.raw, h.dx, h.dz, 7); if (o) return o; } return null; }
}

// move trains apart when they first appear: whichever is behind waits further back
export function untangle(net, movable) {
  const S = net.space ||= new Space(net); S.clear(); for (const t of net.trains.values()) S.body(t);
  const queue = [...movable].sort((a, b) => b.s - a.s); let budget = 6000; const moved = new Set(), tries = new Map();
  while (queue.length && budget-- > 0) {
    const t = queue.pop(); let o = S.clash(t); if (!o) continue; const e = o.t, h = net.at(t.shape, t.s, { k: 0 }), g = net.at(e.shape, e.s, { k: 0 });
    let back = (g.x - h.x) * h.dx + (g.z - h.z) * h.dz >= 0 && !(Math.abs(g.x - h.x) + Math.abs(g.z - h.z) < 1 && t.id < e.id) ? t : e; if (!movable.has(back)) back = t; const n = (tries.get(back) || 0) + 1; tries.set(back, n); if (n > 60) continue;
    S.lift(back); const other = back === t ? e : t; for (let i = 0; i < 90; i++) { back.s -= 6; budget -= .05; net.at(back.shape, back.s, back.h); const c = S.clash(back); if (!c || c.t !== other) break; } S.body(back); moved.add(back); queue.push(back); if (back === t) queue.push(e);
  }
  return moved;
}

// is this train, directly or through others, waiting for itself?
function ring(t) { let l = t.lead; for (let i = 0; l && i < 8; i++) { if (l === t) return true; if ((l.v || 0) > .5 || l.lim - l.s > 40) return false; l = l.lead; } return false; }

/* ---------- junctions ---------- */
// Where tracks cross or join, one train at a time holds the junction, unless the others use a track that doesn't
// conflict. A train takes every junction it could end up standing in at once, or waits outside the first.
export class Junctions {
  constructor(net) { this.net = net; const z = net.d.zones || { at: [], bad: [] }; this.at = z.at.map(l => { const o = []; for (let i = 0; i < l.length; i += 4) o.push({ z: l[i], c: l[i + 1], a: l[i + 2], b: l[i + 3] }); return o; }); this.bad = z.bad.map(l => { const s = new Set(); for (let i = 0; i < l.length; i += 2) { s.add(l[i] * 1000 + l[i + 1]); s.add(l[i + 1] * 1000 + l[i]); } return s; }); this.held = new Map(); }
  free(t, q) { const h = this.held.get(q.z); if (h) for (const [o, c] of h) if (o !== t && this.bad[q.z].has(c * 1000 + q.c)) return o; return null; }
  hold(t, q) { let h = this.held.get(q.z); if (!h) this.held.set(q.z, h = new Map()); h.set(t, q.c); }
  drop(t) { for (const h of this.held.values()) h.delete(t); }
  // junctions the train's body is standing in now
  inside(t) { return (this.at[t.p.shape] || []).filter(q => t.s > q.a && t.s - t.L < q.b); }
  // those, plus any further junction it would block the first ones to reach
  needs(t) { const l = this.at[t.p.shape] || [], o = this.inside(t); if (!o.length) return o; for (const q of l) if (!o.includes(q) && q.a >= t.s && q.a < o.at(-1).b + t.L + 15) o.push(q); return o; }
  // take junctions over from trains that have reserved them but are not in them yet
  take(t, chain, now) {
    const rob = []; for (const q of chain) for (const [o, c] of this.held.get(q.z) || []) { if (o === t || !this.bad[q.z].has(c * 1000 + q.c)) continue; const z = this.at[o.p.shape].find(z => z.z === q.z && o.s - o.L < z.b); if ((o.v || 0) > .3 || now - (o.go || 0) < 8 || !z || o.s > z.a - 3) return false; rob.push([o, q.z, z.a - 7]); }
    for (const [o, z, m] of rob) { this.held.get(z).delete(o); o.zones?.delete(z); o.lim = Math.min(o.lim, Math.max(o.s, m)); } return true;
  }
  // let go of what is behind, then ask for what is ahead. Returns how far the nose may go
  ask(t, now) {
    const l = this.at[t.p.shape]; if (!l || !l.length) { if (t.zones) { this.drop(t); t.zones = null; } return Infinity; } const tail = t.s - t.L, v = t.v || 0, reach = t.s + v * v / 2.2 + 45; t.zones ||= new Set();
    for (const z of t.zones) if (!l.some(q => q.z === z && tail < q.b)) { this.held.get(z)?.delete(t); t.zones.delete(z); }
    for (let i = 0; i < l.length; i++) {
      const q = l[i]; if (q.b < tail || t.zones.has(q.z)) continue; if (q.a > reach) break; if (q.a < t.s - 1) { this.hold(t, q); t.zones.add(q.z); continue; }
      const chain = [q]; for (let j = i + 1; j < l.length && l[j].a < chain.at(-1).b + t.L + 15; j++) if (!t.zones.has(l[j].z)) chain.push(l[j]); let who = null; for (const c of chain) if ((who = this.free(t, c))) break;
      if (!who) { const h = { k: t.h.k }, S = this.net.space; for (let x = chain[0].b; x < chain.at(-1).b + t.L + 12; x += 14) { this.net.at(t.shape, x, h); const o = S.at(t, h.x - h.dz * h.w, h.z + h.dx * h.w, h.raw, h.dx, h.dz, 8); if (o && (o.t.v || 0) < 4) { who = o.t; break; } } } // no room on the far side: don't block the junction
      // a ring of trains all waiting on each other: let the longest-waiting one go
      if (who && !(t.wait > 25 && ring(t) && this.take(t, chain, now))) { t.lead = who; return q.a - 7; }
      for (const c of chain) { this.hold(t, c); t.zones.add(c.z); } t.go = now;
    }
    return Infinity;
  }
}
// trains that appear inside a junction someone else holds are placed outside it
function clearJunctions(net, movable) {
  const J = net.junctions ||= new Junctions(net), moved = new Set(); for (const t of net.trains.values()) if (!movable.has(t)) for (const q of J.inside(t)) { J.hold(t, q); (t.zones ||= new Set()).add(q.z); }
  for (const t of [...movable].sort((a, b) => b.s - a.s)) { J.drop(t); t.zones = new Set(); for (let n = 0; n < 12; n++) { const need = J.needs(t); if (!need.some(q => J.free(t, q))) break; t.s = Math.min(...need.map(q => q.a)) - 7; moved.add(t); } for (const q of J.needs(t)) { J.hold(t, q); t.zones.add(q.z); } net.at(t.shape, t.s, t.h); }
  return moved;
}
export function arrange(net, movable) { const moved = new Set(); let set = movable; for (let i = 0; i < 6; i++) { const a = untangle(net, movable), b = clearJunctions(net, movable); for (const t of a) moved.add(t); for (const t of b) moved.add(t); if (!b.size) break; } return moved; }

// how far may each train's nose go? up to the train in front, or the edge of a junction someone else holds
export function signal(net, now) {
  const S = net.space ||= new Space(net), J = net.junctions ||= new Junctions(net), h = { k: 0 }; S.clear(); for (const t of net.trains.values()) S.body(t); for (const m of J.held.values()) for (const t of m.keys()) if (net.trains.get(t.id) !== t) m.delete(t);
  for (const t of [...net.trains.values()].sort((a, b) => (b.wait || 0) - (a.wait || 0) || (a.id < b.id ? -1 : 1))) { // longest wait goes first
    const v = t.v || 0, look = v * v / 2.2 + 44, was = t.lead; t.lim = J.ask(t, now); if (t.lead === was && t.lim === Infinity) t.lead = null; h.k = t.h.k;
    for (let q = 6; q < look; q += 8) { net.at(t.shape, t.s + q, h); const o = S.at(t, h.x - h.dz * h.w, h.z + h.dx * h.w, h.raw, h.dx, h.dz, 8); if (o) { const m = t.s + q - 14; if (m < t.lim) { t.lim = m; t.lead = o.t; } break; } }
    t.wait = t.lim - t.s < 25 && v < 1 && !t.here ? (t.wait || 0) + .5 : 0;
  }
}

// one train, one time step
export function drive(net, t, now, dt) {
  const d = t.p.d, n = d.length, half = t.L / 2; if (t.nx >= n) t.nx = n - 1; let stop = d[t.nx] + half, left = stop - t.s;
  if (t.here) {
    t.v = 0; t.moving = false; t.gap = 0; const waited = now - t.since, last = t.nx === n - 1; if (last) { t.done = waited > 25; return; }
    if (waited < (t.R[t.nx + 1] - now < 15 ? 8 : 14) || now < t.A[t.nx] + (t.live ? t.held ? 60 : 12 : 0) || t.lim - t.s < 12) return;
    t.nx++; t.here = false; stop = d[t.nx] + half; left = stop - t.s;
  }
  const over = t.R[t.nx] - now, free = t.lim === undefined ? Infinity : Math.max(0, t.lim - t.s); let top = 23; if (over < 0) top += Math.min(19, -over * .16);
  let want = over > 0 ? left / Math.max(1, over - (t.v || 0) / 2.4) : top; if (left > 300) want *= 1.08; want = Math.max(Math.min(want, top), 1); want = Math.min(want, Math.sqrt(2.1 * Math.max(0, left)) + .15, Math.sqrt(2 * free));
  t.v = Math.max(0, (t.v || 0) + Math.max(-3.2 * dt, Math.min(1.25 * dt, want - (t.v || 0)))); t.s += Math.min(t.v * dt, left, free); left = stop - t.s; t.braking = want < t.v - .05 || left < t.v * t.v / 1.9;
  if (left < .03) { t.s = stop; t.v = 0; t.here = true; t.since = now; t.moving = false; t.gap = 0; } else { t.moving = true; t.gap = left; }
}
