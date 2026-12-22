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
  recorded() {
    const S = this.snaps, N = this.net; let a = 0, b = S.length; while (a < b) { const m = (a + b) >> 1; S[m][0] <= this.t ? a = m + 1 : b = m; }
    const A = S[a - 1], B = S[a]; this.gap = !A || this.t - A[0] > 95 && (!B || B[0] - A[0] > 95);
    if (this.gap) { N.trains.clear(); if (this.playing && B && B[0] > this.t) this.t = B[0]; return; } // nothing was recorded here: skip ahead
    if (this.A !== A) { this.A = A; this.nextOf = new Map(); if (B && B[0] - A[0] < 95) for (let i = 1; i < B.length; i += 3) this.nextOf.set(B[i], [B[i + 1], B[i + 2]]); this.span = B ? B[0] - A[0] : 30; }
    const u = Math.min(1, (this.t - A[0]) / this.span), seen = new Set();
    for (let i = 1; i < A.length; i += 3) {
      const id = 'rec' + A[i], p = N.patterns[A[i + 1]], nx = this.nextOf.get(A[i]); if (!p) continue; seen.add(id); let t = N.trains.get(id);
      if (!t || t.p !== p) { t = N.make(id, p, null, 0); t.rec = true; N.trains.set(id, t); }
      const s0 = A[i + 2], s1 = nx && nx[0] === A[i + 1] && nx[1] >= s0 && nx[1] - s0 < 3000 ? nx[1] : s0, half = t.L / 2; t.s = s0 + (s1 - s0) * u; let j = 0; while (j < p.d.length - 1 && p.d[j] + half < t.s - 6) j++;
      t.nx = j; t.gap = Math.max(0, p.d[j] + half - t.s); t.moving = s1 - s0 > 4 || t.gap > 8;
    }
    for (const k of N.trains.keys()) if (!seen.has(k)) N.trains.delete(k);
  }
}
