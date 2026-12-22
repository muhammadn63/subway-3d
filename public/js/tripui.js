// The Trip panel: choose two stations, pick a trip, follow it on the map.
import { Planner } from './trip.js';
import { baseOf } from './net.js';

export class TripUI {
  constructor(app) {
    Object.assign(this, app); this.app = app; this.planner = new Planner(app.net); this.from = this.to = null; this.access = 120; this.options = []; this.trip = null; this.follow = false; this.checked = 0; this.field = null;
    try { this.access = +localStorage.getItem('s3d.access') || 120; } catch { /* storage is off */ }
    const { $ } = app;
    for (const f of ['from', 'to']) {
      const i = $('t' + f); i.onfocus = () => { this.field = f; i.select(); this.suggest(); }; i.oninput = () => { this[f] = null; this.suggest(); };
      i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('tsug').querySelector('button')?.click(); } else if (e.key === 'ArrowDown') { e.preventDefault(); $('tsug').querySelector('button')?.focus(); } };
    }
    $('tsug').onkeydown = e => { const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); const l = [...$('tsug').querySelectorAll('button')], n = l.indexOf(document.activeElement) + d; (n < 0 ? $('t' + this.field) : l[Math.min(n, l.length - 1)]).focus(); };
    $('tswap').onclick = () => { [this.from, this.to] = [this.to, this.from]; this.fill(); this.find(); };
    $('tnear').onclick = () => this.near(); $('tclose').onclick = () => this.close(); $('tbopen').onclick = () => this.open(); $('tbend').onclick = () => this.end();
    for (const [id, d] of [['tless', -60], ['tmoreb', 60]]) $(id).onclick = () => { this.access = Math.min(1200, Math.max(0, this.access + d)); try { localStorage.setItem('s3d.access', this.access); } catch { /* storage is off */ } this.fill(); this.find(); };
  }
  get shown() { return !this.$('trip').hidden; }
  open(from, to) { const { $ } = this; this.app.clear(); if (from) this.from = from; if (to) this.to = to; $('trip').hidden = false; $('tripbar').hidden = true; $('tripb').setAttribute('aria-expanded', 'true'); this.fill(); if (this.trip) this.paintTrip(); else { this.find(); if (!this.from) $('tfrom').focus(); else if (!this.to) $('tto').focus(); } }
  close() { const { $ } = this; $('trip').hidden = true; $('tripb').setAttribute('aria-expanded', 'false'); this.bar(); }
  // shrink to the slim bar when something else needs the space
  tuck() { if (this.shown) this.close(); }
  bar() { const { $ } = this, t = this.trip; $('tripbar').hidden = !t || this.shown; if (!t) return; const l = t.legs.at(-1); $('tbt').textContent = t.finished ? 'You’ve arrived at ' + l.alight.name : t.warn.length ? t.warn[0].text : 'To ' + l.alight.name + ' · arrive ' + this.at(t.arr); $('tripbar').classList.toggle('bad', !!t.warn.length); }
  fill() { const { $ } = this; $('tfrom').value = this.from?.name || ''; $('tto').value = this.to?.name || ''; for (const f of ['from', 'to']) $('t' + f + 'n').textContent = this[f]?.note || ''; $('tacc').textContent = this.access ? this.access / 60 + ' min' : 'None'; $('tsug').hidden = true; }
  suggest() {
    const { $, el } = this, f = this.field, q = $('t' + f).value, l = this[f] && q === this[f].name ? this.saved() : q.trim() ? this.search(q).slice(0, 7) : this.saved(); $('tsug').replaceChildren(...l.map(p => { const li = el('li'), b = el('button'), n = el('span', 'to'); n.append(p.label ? p.label + ' · ' : '', p.place?.name || p.name); const note = (p.place || p).note; if (note) n.append(el('small', 'note', note)); b.append(n, this.lines(p.place || p)); b.onclick = () => this.set(f, p.place || p); li.append(b); return li; }), ...(q.trim() && !l.length ? [el('li', 'none', 'No station with that name.')] : [])); $('tsug').hidden = !$('tsug').children.length;
  }
  set(f, p) { this[f] = p; this.trip = null; this.fill(); if (!this.from) this.$('tfrom').focus(); else if (!this.to) this.$('tto').focus(); else this.$('t' + f).blur(); this.fill(); this.find(); }
  near() { const { $ } = this; $('tnear').textContent = 'Locating…'; this.locate(p => { $('tnear').textContent = 'Near me'; this.set('from', p); }, why => { $('tnear').textContent = 'Near me'; this.say(why + ' Type a station name instead.'); }); }
  say(t) { const { $, el } = this; this.app.highlight(null); $('tout').replaceChildren(el('p', 'none', t)); }
  data() { const n = this.net, age = this.clock() - n.liveAt; return !n.liveTrips ? this.hosted() ? 'Live data is missing, so these times come from the timetable.' : 'These times come from the timetable.' : age > 90 ? 'Live data is ' + Math.round(age / 60) + ' min old, so these times may be off.' : ''; }
  find() {
    if (!this.from || !this.to) { this.trip = null; this.options = []; if (!this.from && !this.to) this.$('tout').replaceChildren(); this.app.highlight(null); return; } if (this.replaying()) this.live();
    const r = this.planner.plan(this.from, this.to, this.clock(), { access: this.access }); this.trip = null; this.follow = false; this.options = r.options;
    if (r.why === 'same') return this.say('You’re already there. From and To are the same station.'); if (r.why === 'notrains') return this.say('There are no trains to plan with right now. Try again in a minute.');
    if (r.why === 'none') return this.say(this.from.routes[0] === 'SI' !== (this.to.routes[0] === 'SI') ? 'The Staten Island Railway isn’t connected to the subway by train. You’d need the ferry, which this map doesn’t cover.' : 'No way there by subway in the next 4 hours. A line may be closed at this time.');
    this.paint(); this.app.highlight(this.options[0], true);
  }
  mins(s) { return Math.max(1, Math.round(s / 60)) + ' min'; }
  src(live) { return this.el('span', 'src' + (live ? ' lv' : ''), live ? 'live' : 'scheduled'); }
  chain(o) { const c = this.el('span', 'chain'); o.legs.forEach((l, i) => { if (i) c.append(this.el('span', 'ar', '›')); c.append(this.bullet(l.route)); }); return c; }
  paint() {
    const { $, el } = this, now = this.clock(), note = this.data(), best = this.options[0];
    $('tout').replaceChildren(...(note ? [el('p', 'tnote', note)] : []), ...this.options.map((o, i) => {
      const b = el('button', 'opt'), top = el('span', 'o1'), l = o.legs[0], line = el('span', 'o2'), tight = o.legs.filter(x => x.tight && x !== l).length; top.append(el('b', '', this.mins(o.arr - now)), el('span', '', 'arrive ' + this.at(o.arr)), this.chain(o)); line.append(o.changes ? o.changes + (o.changes > 1 ? ' changes' : ' change') : 'No changes'); if (tight) line.append(el('span', 'tight', 'tight')); if (i === 0 && this.options.length > 1) line.append(el('span', 'pick', o.arr <= Math.min(...this.options.map(q => q.arr)) ? 'Fastest' : 'Fewest changes'));
      const t = el('span', 'o3'); t.append('Catch the ', this.bullet(l.route), ' to ' + l.head + ' at ' + this.at(l.dep) + ' ', this.src(l.live)); b.append(top, line, t); b.onclick = () => this.choose(o); const show = () => { if (!this.trip) this.app.highlight(o); }; b.onmouseenter = b.onfocus = show; return b;
    }));
  }
  choose(o) { this.trip = { ...o, warn: [], now: 0, bad: -1 }; this.chosenAt = this.clock(); this.follow = false; this.app.highlight(this.trip, true); this.recheck(); this.paintTrip(); this.$('tout').querySelector('button')?.focus({ preventScroll: true }); }
  paintTrip() {
    const { $, el } = this, t = this.trip, now = this.clock(), out = [], btn = (txt, f, cls = 'pill') => { const b = el('button', cls, txt); b.onclick = f; return b; }; if (!t) return;
    const had = document.activeElement?.dataset?.k; if (this.options.length > 1) out.push(btn('Other trips', () => { this.trip = null; this.paint(); this.app.highlight(this.options[0], true); this.bar(); }, 'lk')); const note = this.data(); if (note) out.push(el('p', 'tnote', note));
    const h = el('p', 'tsum'); if (t.warn.length) h.append(el('b', '', 'This trip has changed')); else h.append(el('b', '', t.finished ? 'You’ve arrived' : this.mins(t.arr - now)), t.finished ? '' : ' · arrive ' + this.at(t.arr)); out.push(h);
    for (const w of t.warn) { const d = el('div', 'twarn'), l = t.legs[w.leg]; d.setAttribute('role', 'alert'); d.append(el('b', '', w.text)); if (l.backup) { const p = el('p'); p.append('Next: ', this.bullet(l.backup.route), ' to ' + l.backup.head + ' at ' + this.at(l.backup.dep) + ' ', this.src(l.backup.live)); d.append(p); } d.append(btn('Update my trip', () => this.redo())); out.push(d); }
    const ol = el('ol', 'legs'); t.legs.forEach((l, i) => {
      const li = el('li', l.done ? 'done' : ''), c = this.color(l.route); li.style.setProperty('--r', c); if (i) { const p = el('p', 'chg'); p.append(el('b', '', 'Change at ' + l.board.name), ' · ' + this.mins(l.walk) + ' walk, estimated'); if (l.tight && !l.boarded) p.append(' ', el('span', 'tight', l.spare < 0 ? 'missed' : 'tight, ' + (l.spare < 60 ? 'under 1' : '1') + ' min to spare')); ol.append(el('li', 'gap')); ol.lastChild.append(p); }
      const a = el('p', 'st'); a.append(el('b', '', l.riding ? 'On board' : l.board.name), el('span', 'at', l.riding ? '' : this.at(l.dep))); const m = el('p', 'md'); m.append(this.bullet(l.route), ' to ' + l.head + ' · ' + l.stops + (l.stops > 1 ? ' stops ' : ' stop '), this.src(l.live)); const z = el('p', 'st'); z.append(el('b', '', l.alight.name), el('span', 'at', this.at(l.arr))); li.append(a, m, z);
      if ((l.tight || !i) && l.backup && !l.boarded && !t.warn.length) { const p = el('p', 'bk'); p.append(i ? 'If you miss it: ' : 'Next one: ', this.bullet(l.backup.route), ' at ' + this.at(l.backup.dep) + ' ', this.src(l.backup.live)); li.append(p); } ol.append(li);
    }); out.push(ol);
    if (!t.finished) { const r = el('div', 'r'), a = btn('Show my train', () => this.show()), b = btn('Ride along', () => this.show(true)); a.dataset.k = 'a'; b.dataset.k = 'b'; r.append(a, b); out.push(r); } const e = btn('End trip', () => this.end(), 'lk'); e.dataset.k = 'e'; out.push(e); $('tout').replaceChildren(...out); if (had) $('tout').querySelector('[data-k=' + had + ']')?.focus({ preventScroll: true });
  }
  leg() { return this.trip?.legs[this.trip.now]; }
  show(ride) {
    const l = this.leg(); if (!l) return; const t = this.net.trains.get(l.id); this.follow = !!ride; this.close();
    if (t) this.pickTrain(t, { ride: !!ride, dist: ride ? 120 : 420, pitch: ride ? .46 : .6 }); else { this.pickPlace(l.board); this.toast((l.live ? 'Your ' : 'The scheduled ') + baseOf(l.route) + ' hasn’t started yet. It leaves here at ' + this.at(l.dep) + '.'); }
  }
  // plan again from where you are now: aboard a train, waiting to change, or not started
  redo() {
    const t = this.trip, now = this.clock(), i = t.warn[0]?.leg ?? t.now, l = t.legs[t.now], aboard = l && l.boarded && !l.done && t.warn[0]?.kind !== 'gone' ? l.id : null, at = t.now > 0 && !aboard ? l.board : aboard ? l.board : this.from; const r = this.planner.plan(at, this.to, now, { access: t.now || aboard ? 30 : this.access, riding: aboard }); if (!r.options.length) return this.say('No other way there right now.');
    this.options = r.options; this.trip = null; if (aboard || t.now) this.choose(r.options[0]); else { this.paint(); this.app.highlight(r.options[0], true); } this.bar(); void i;
  }
  end() { const { $ } = this; this.trip = null; this.follow = false; this.options = []; this.to = null; this.app.highlight(null); $('tripbar').hidden = true; $('tout').replaceChildren(); if (this.shown) this.close(); }
  recheck() { const t = this.trip; if (!t || t.finished) return; const was = t.warn[0]?.text; this.trip = this.planner.check(t, this.clock()); this.app.highlight(this.trip); const w = this.trip.warn[0]; if (w && w.text !== was && !this.shown) this.toast(w.text); if (this.shown) this.paintTrip(); this.bar(); }
  // called every second
  tick(ts) {
    if (this.shown && !this.trip && this.options.length && ts - this.checked > 15000 && !this.$('tsug').offsetHeight) { this.checked = ts; const f = document.activeElement?.closest?.('#tout'); if (!f) { const r = this.planner.plan(this.from, this.to, this.clock(), { access: this.access }); if (r.options.length) { this.options = r.options; this.paint(); } } }
    if (!this.trip) return; if (ts - this.checked > 15000) { this.checked = ts; this.recheck(); }
    if (!this.follow) return; const l = this.leg(), T = this.sel.train; if (!l) return;
    if (this.waiting) { const n = this.net.trains.get(this.waiting.id); if (n) { this.waiting = null; this.pickTrain(n, { ride: true, dist: 120, pitch: .46 }); } return; } if (!T || !this.sel.ride && !this.sel.cab) { this.follow = false; return; }
    const cur = this.trip.legs.find(x => x.id === T.id); if (!cur) return; const k = T.p.stops.indexOf(cur.off, T.nx), there = k < 0 || k === T.nx && T.here; if (!there) return; const i = this.trip.legs.indexOf(cur), n = this.trip.legs[i + 1]; cur.done = cur.boarded = true; this.trip.now = i + 1;
    if (!n) { this.follow = false; this.trip.finished = true; this.trip.warn = []; this.bar(); this.toast('This is ' + cur.alight.name + '. You’ve arrived.'); return; } this.toast('Changing to the ' + baseOf(n.route) + ' to ' + n.head + '.'); const t = this.net.trains.get(n.id); if (t) this.pickTrain(t, { ride: true, dist: 120, pitch: .46 }); else { this.waiting = n; this.pickPlace(n.board); }
  }
}
