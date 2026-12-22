// Watches the trains as drawn and counts every broken promise, by line. Used by the tests and by `npm run check`.
export const RULES = { next: 'Next stop is not the first station ahead where it stops', agree: 'Train panel and station panel disagree', back: 'Moved backward', jump: 'Jumped', overlap: 'Overlaps another train', platform: 'At a platform but not shown as Now' };
export class Checker {
  constructor(net) { this.net = net; this.seen = new Map(); this.last = new Map(); this.count = {}; this.samples = 0; this.perLine = {}; this.examples = {}; this.cache = new Map(); this.moves = 0; }
  // remember every stop the feed has ever listed for a train
  observe(feed) {
    for (const t of feed.trains) { const l = this.seen.get(t.id) || []; const ids = t.stops.map(s => this.net.byId.get(s[0].slice(0, 3))?.i).filter(i => i !== undefined); if (!ids.length) continue; const k = l.indexOf(ids[0]); this.seen.set(t.id, (k < 0 ? l.filter(i => !ids.includes(i)) : l.slice(0, k)).concat(ids)); }
  }
  where(shape, i) { if (this.net.on) { const q = this.net.on[this.net.shapes.indexOf(shape)].get(i); return q === undefined ? null : q; } let m = this.cache.get(shape); if (!m) this.cache.set(shape, m = new Map()); if (!m.has(i)) { const s = this.net.stations[i]; m.set(i, this.net.nearest(shape, s.x, s.z)); } return m.get(i); }
  hit(rule, t, note) { const r = t.route.replace(/X$/, ''); (this.count[rule] ||= {})[r] = (this.count[rule][r] || 0) + 1; const e = this.examples[rule] ||= []; if (e.length < 6) e.push(r + ' ' + note); }
  // movement, called often
  motion(dt) { for (const t of this.net.trains.values()) { const w = this.last.get(t.id); if (w && w.shape === t.shape) { this.moves++; const d = t.s - w.s; if (d < -.05) this.hit('back', t, d.toFixed(0) + ' m'); else if (d > 48 * dt + .5) this.hit('jump', t, '+' + d.toFixed(0) + ' m'); } else if (w) { const h = this.net.at(t.shape, t.s, { k: 0 }), d = Math.hypot(h.x - w.x, h.z - w.z); if (d > 48 * dt + 30) this.hit('jump', t, 'new track, ' + d.toFixed(0) + ' m'); } const h = t.h; this.last.set(t.id, { s: t.s, shape: t.shape, x: h.x, z: h.z }); } }
  // everything else, called every 15 seconds or so
  sample(now) {
    const N = this.net, S = N.stations, cells = new Map(), key = (x, z) => Math.floor(x / 20) * 100003 + Math.floor(z / 20), name = i => S[i]?.name;
    for (const t of N.trains.values()) {
      const line = t.route.replace(/X$/, ''); this.perLine[line] = (this.perLine[line] || 0) + 1; this.samples++; const half = t.L / 2, list = this.seen.get(t.id) || t.p.stops, drawn = t.p.stops[t.nx];
      const extra = (t.usual?.stops || []).filter(i => !list.includes(i)); let want = list.find(i => { const d = this.where(t.shape, i); return d !== null && d + half >= t.s - .05; });
      if (want !== undefined && want !== drawn && extra.includes(drawn)) { const a = this.where(t.shape, drawn), b = this.where(t.shape, want); if (a !== null && a < b && a + half >= t.s - .05) want = drawn; } // the timetable knows of an earlier stop the feed had already dropped
      if (want !== undefined && want !== drawn) this.hit('next', t, 'near ' + name(want) + ', shows ' + name(drawn));
      const place = N.placeOf.get(drawn), last = t.nx === t.p.stops.length - 1; if (place && !last && t.A) { const a = N.arrivals(place, now).find(x => x.id === t.id), e = N.eta(t, t.nx, now); if (!a || Math.abs(a.at - e) > 1) this.hit('agree', t, 'at ' + place.name); else if (!t.moving && a.at - now >= 30) this.hit('platform', t, 'at ' + place.name); }
      const h = { k: 0 }; for (let q = 4; q < t.L; q += 9) { N.at(t.shape, t.s - q, h); const x = h.x - h.dz * h.w, z = h.z + h.dx * h.w, o = { t, x, z, y: h.raw, dx: h.dx, dz: h.dz }, a = Math.floor(x / 20), b = Math.floor(z / 20); let bad = null;
        for (let i = -1; i < 2 && !bad; i++) for (let j = -1; j < 2 && !bad; j++) for (const c of cells.get((a + i) * 100003 + b + j) || []) { if (c.t === t || Math.abs(c.y - o.y) > 3.6) continue; const rx = c.x - x, rz = c.z - z, along = Math.abs(rx * h.dx + rz * h.dz), side = Math.abs(rz * h.dx - rx * h.dz); if (along < 4.5 && side < 1.6) { bad = c.t; break; } }
        if (bad) { this.hit('overlap', t, 's ' + t.s.toFixed(0) + ' v ' + (t.v || 0).toFixed(1) + ' age ' + Math.round(now - (t.born || 0)) + ' and v ' + (bad.v||0).toFixed(1) + ' age ' + Math.round(now - (bad.born || 0)) + ' ' + bad.route + ' near ' + name(drawn) + (N.junctions ? ' ' + JSON.stringify([t, bad].map(q => [q.id, Math.round(q.s), [...(q.zones || [])], (N.junctions.at[q.p.shape] || []).filter(z => z.b > q.s - q.L - 150 && z.a < q.s + 150)])) : '')); break; } const k = key(x, z); (cells.get(k) || cells.set(k, []).get(k)).push(o); }
    }
  }
  report() { const o = {}; for (const r in RULES) { const c = this.count[r] || {}; o[r] = { total: Object.values(c).reduce((a, b) => a + b, 0), lines: c, examples: this.examples[r] || [] }; } return { samples: this.samples, moves: this.moves, rules: o }; }
  table() { const lines = Object.keys(this.perLine).sort(), pad = (s, n) => String(s).padEnd(n); let out = pad('Line', 6) + pad('Checks', 9) + Object.keys(RULES).map(r => pad(r, 10)).join('') + '\n'; for (const l of lines) out += pad(l, 6) + pad(this.perLine[l], 9) + Object.keys(RULES).map(r => pad(this.count[r]?.[l] || 0, 10)).join('') + '\n'; return out + pad('All', 6) + pad(this.samples, 9) + Object.keys(RULES).map(r => pad(Object.values(this.count[r] || {}).reduce((a, b) => a + b, 0), 10)).join(''); }
}
