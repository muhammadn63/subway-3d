// A stand-in for the real subway and its feed, for testing: SIMULATED data, never shown in the app.
// Trains really run (late, early, held, skipping stops); the "feed" reports them the way the MTA's does:
// a stop disappears once the train leaves it, predictions wobble, and updates arrive every 15 to 30 seconds.
import { nyc } from '../public/js/net.js';
export function rng(seed) { return () => (seed = seed * 16807 % 2147483647) / 2147483647; }
export class Sim {
  constructor(net, start, seed = 11, { skips = .04, wobble = 25 } = {}) {
    this.net = net; this.rnd = rng(seed); this.wobble = wobble; net.day = null; net.loadDay(start); this.day = nyc(start); this.runs = [];
    for (const t of net.trips) {
      if (t.t1 < start - 600 || t.t0 > start + 6000) continue; const r = this.rnd; let a = t.t0 + Math.max(0, (r() - .35) * 240); const stops = t.p.stops.map((i, k) => ({ i, dep: (a += k ? t.tm[k - 1] * (.93 + r() * .16) + (r() < .02 ? 60 + r() * 150 : 0) : 0) }));
      for (const s of stops) s.arr = s.dep - 25; const out = new Set(); if (r() < skips && stops.length > 8) { const k = 2 + Math.floor(r() * (stops.length - 6)); out.add(k); out.add(k + 1); }
      this.runs.push({ id: 'live' + t.id, r: t.p.route, p: t.p, start: t.t0 - this.day.midnight, stops: stops.filter((_, k) => !out.has(k)), skipped: [...out].map(k => t.p.stops[k]), bias: 0 });
    }
    this.space();
  }
  space() { // trains on one pattern keep their order
    const by = new Map(); for (const r of this.runs) { const k = r.r + this.net.dir(r.p); (by.get(k) || by.set(k, []).get(k)).push(r); }
    for (const l of by.values()) { const last = new Map(); l.sort((a, b) => a.stops[0].dep - b.stops[0].dep); for (const r of l) { let push = 0; for (const s of r.stops) { const p = last.get(s.i); if (p && s.dep + push < p + 95) push = p + 95 - s.dep; s.dep += push; s.arr += push; last.set(s.i, s.dep); } } }
  }
  feed(now) {
    const trains = [], N = this.net, iso = this.day.ymd;
    for (const r of this.runs) {
      const left = r.stops.filter(s => s.dep > now); if (!left.length || r.stops[0].dep > now + 1800) continue; r.bias = r.bias * .8 + (this.rnd() - .5) * this.wobble; const f = left[0], here = f.arr <= now;
      trains.push({ id: r.id, r: r.r, date: iso, start: r.start, run: r.stops[0].dep <= now + 20, stopped: here && this.rnd() < .7, stops: left.map((s, k) => { const w = k ? r.bias * Math.min(3, k) : r.bias * .5, a = Math.round(Math.max(now - 5, s.arr + (here && !k ? 0 : w))); return [N.stations[s.i].id + N.dir(r.p), a + 25, a]; }) });
    }
    return { at: Math.floor(now), trains };
  }
}
