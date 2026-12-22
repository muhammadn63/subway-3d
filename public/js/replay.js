// The time machine: replays recorded positions, or the timetable, at any speed.
export class Replay {
  constructor(net) { this.net = net; this.hours = new Map(); this.snaps = []; this.speed = 60; this.playing = false; this.src = 'timetable'; this.info = null; this.busy = {}; }
  get loading() { return Math.floor(this.t / 3600) in this.busy; }
  async index() { try { const r = await fetch('api/history'); this.none = r.status === 404; if (r.ok && (r.headers.get('content-type') || '').includes('json')) { const d = await r.json(); this.info = d.hours?.length && d.last - d.first >= 60 ? d : null; } } catch { this.info = null; } return this.info; }
  use(src, t, midnight) {
    this.src = src; this.net.trains = new Map(); if (src === 'recorded') { this.min = this.info.first; this.max = this.info.last; } else { this.min = midnight; this.max = midnight + 86399; }
    this.t = Math.min(this.max, Math.max(this.min, t)); this.gap = false;
  }
  load(h) {
    if (this.hours.has(h) || !this.info.hours.includes(h)) return; this.hours.set(h, []); if (this.hours.size > 6) this.hours.delete([...this.hours.keys()].sort((a, b) => Math.abs(b - h) - Math.abs(a - h))[0]);
    this.busy[h] = 1; fetch('api/history?h=' + h).then(r => r.ok ? r.json() : []).then(l => { this.hours.set(h, l); this.snaps = [...this.hours.values()].flat().sort((a, b) => a[0] - b[0]); }).catch(() => this.hours.delete(h)).finally(() => delete this.busy[h]);
  }
  tick(dt) {
    if (this.playing) { this.t += dt * this.speed; if (this.t >= this.max) { this.t = this.max; this.playing = false; } }
    if (this.src === 'recorded') { const h = Math.floor(this.t / 3600); this.load(h); if (this.t % 3600 > 1800) this.load(h + 1); else if (this.t % 3600 < 90) this.load(h - 1); this.recorded(); } else this.net.refresh(this.t, true);
    return this.t;
  }
  // one saved moment as key -> [track, line, distance, next stop, stops]; the first recordings stored timetable patterns instead of tracks
  read(r) { if (r.seen) return r.seen; const m = new Map(), N = this.net, L = Object.keys(N.routes); if (r[1] === -2) for (let i = 2; i < r.length; i += 5) m.set(r[i], [r[i + 1], L[r[i + 2]], r[i + 3], r[i + 4]]); else for (let i = 1; i < r.length; i += 3) { const p = N.patterns[r[i + 1]]; if (p) m.set(r[i], [p.shape, p.route, r[i + 2], null, p]); } Object.defineProperty(r, "seen", { value: m, enumerable: false }); return m; }
  recorded() {
    const S = this.snaps, N = this.net; let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; S[m][0] <= this.t ? a = m + 1 : b = m; }
    const A = S[a - 1], B = S[a]; this.gap = !A || this.t - A[0] > 95 && (!B || B[0] - A[0] > 95);
    if (this.gap) { if (!this.loading) N.trains.clear(); if (this.playing && B && B[0] > this.t) this.t = B[0]; return; } // nothing was recorded here: skip ahead
    const near = B && B[0] - A[0] < 95, u = Math.min(1, (this.t - A[0]) / (B ? B[0] - A[0] : 30)), P = this.read(A), Q = near ? this.read(B) : new Map(), seen = new Set();
    for (const [k, [shape, route, s0, next, pat]] of P) {
      const id = 'rec' + k, q = Q.get(k); seen.add(id); let t = N.trains.get(id); if (!t || t.p.shape !== shape || t.route !== route) { const usual = pat || (N.byRoute[route] || []).filter(p => p.shape === shape).reduce((m, p) => !m || p.stops.length > m.stops.length ? p : m, null) || { stops: [...N.on[shape].keys()], d: [...N.on[shape].values()], head: '' }; t = N.make(id, { route, shape, head: usual.head, stops: usual.stops, d: usual.d }, null, null); t.rec = true; N.trains.set(id, t); }
      const s1 = q && q[0] === shape && q[2] >= s0 && q[2] - s0 < 3000 ? q[2] : s0, half = t.L / 2, was = t.s; t.s = s0 + (s1 - s0) * u; t.v = (s1 - s0) / (B ? B[0] - A[0] : 30); let j = next === null || next === undefined ? -1 : t.p.stops.indexOf(next); while (j >= 0 && j < t.p.d.length - 1 && t.p.d[j] + half < t.s - 6) j++; if (j < 0) { j = 0; while (j < t.p.d.length - 1 && t.p.d[j] + half < t.s - 6) j++; }
      t.nx = j; t.gap = Math.max(0, t.p.d[j] + half - t.s); t.here = s1 - s0 < 4 && t.gap < 8; t.moving = !t.here;
    }
    for (const k of N.trains.keys()) if (!seen.has(k)) N.trains.delete(k);
  }
}
