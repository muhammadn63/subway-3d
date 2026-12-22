// Everyday extras: saved stations, links to a view, replay highlights, elevator outages, the first-visit tips and the More menu.
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('s3d.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('s3d.' + k, JSON.stringify(v)); } catch { /* storage is off: it lasts until the page closes */ } } };
export { store };

export class Extras {
  constructor(app) {
    Object.assign(this, app); this.mine = store.get('saved', { home: null, work: null, fav: [] }); this.outages = null; this.set = { voice: false, sound: false, weather: true, holiday: false, simple: false, ...store.get('set', {}) }; this.on = {}; this.acts = {}; const { $ } = app;
    for (const b of document.querySelectorAll('#pacts [data-as]')) b.onclick = () => this.toggleSaved(b.dataset.as); $('ptrip').onclick = () => this.trip().open(null, this.sel.place);
    for (const b of document.querySelectorAll('#menu [data-set]')) b.onclick = () => this.flip(b.dataset.set); for (const b of document.querySelectorAll('#menu [data-act]')) b.onclick = () => { $('menu').hidden = true; this.acts[b.dataset.act]?.(); }; this.paintMenu();
    this.acts.share = () => this.share(); $('gn').onclick = () => this.tip(this.gi + 1); $('gs').onclick = () => this.tip(9); addEventListener('hashchange', () => this.openLink());
  }
  /* saved stations */
  place(k) { return k && this.net.places.find(p => p.key === k); }
  saved() { const m = this.mine, o = []; for (const [k, l] of [['home', 'Home'], ['work', 'Work']]) { const p = this.place(m[k]); if (p) o.push({ label: l, place: p }); } for (const k of m.fav) { const p = this.place(k); if (p && k !== m.home && k !== m.work) o.push({ label: '', place: p }); } return o; }
  toggleSaved(as) { const k = this.sel.place?.key, m = this.mine; if (!k) return; if (as === 'fav') m.fav = m.fav.includes(k) ? m.fav.filter(x => x !== k) : [...m.fav, k]; else m[as] = m[as] === k ? null : k; store.set('saved', m); this.paintPlace(); }
  paintPlace() { // the station panel's own row, and its elevators
    const { $, el } = this, p = this.sel.place; $('pacts').hidden = !p; $('lifts').hidden = true; if (!p) return; const m = this.mine; for (const b of document.querySelectorAll('#pacts [data-as]')) b.setAttribute('aria-pressed', b.dataset.as === 'fav' ? m.fav.includes(p.key) : m[b.dataset.as] === p.key);
    if (this.replaying() || !this.outages) return; const l = this.brokenAt(p); $('lifts').hidden = false; const k = p.key + l.map(o => o.id).join(); if (this.lk === k) return; this.lk = k;
    if (!l.length) { $('lifts').replaceChildren(el('p', 'okl', 'No elevator or escalator outages reported here.')); return; } const d = el('details', 'plan'), s = el('summary'), n = f => l.filter(o => o.kind === f).length, w = [['elevator', n('elevator')], ['escalator', n('escalator')]].filter(x => x[1]).map(([a, c]) => c + ' ' + a + (c > 1 ? 's' : '')).join(' and '); s.append(el('b', '', w + ' out of service')); d.append(s); for (const o of l) { const q = el('p'); q.append(el('b', '', (o.kind === 'elevator' ? 'Elevator ' : 'Escalator ') + o.id), o.serving ? ' · ' + o.serving : '', o.back ? '. Expected back: ' + o.back.replace(/:00 (AM|PM)/, ' $1') : ''); d.append(q); } $('lifts').replaceChildren(d);
  }
  brokenAt(p) { const ids = new Set(p.members.map(m => m.id)), norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\b(street|st|avenue|av|square|sq|station)\b/g, '').replace(/\s+/g, ' ').trim(), names = p.members.map(m => norm(m.name)); return (this.outages || []).filter(o => o.stops.length ? o.stops.some(s => ids.has(s)) : names.includes(norm(o.station)) && o.lines.some(l => p.routes.includes(l))); }
  async pollOutages() { try { const r = await fetch('api/outages'); if (r.ok) { this.outages = (await r.json()).outages; this.lk = ''; this.paintPlace(); } } catch { /* try again later */ } setTimeout(() => this.pollOutages(), 300000); }
  /* menu */
  flip(k) { this.set[k] = !this.set[k]; store.set('set', this.set); this.paintMenu(); this.on[k]?.(this.set[k]); }
  paintMenu() { for (const b of document.querySelectorAll('#menu [data-set]')) b.setAttribute('aria-checked', !!this.set[b.dataset.set]); }
  /* links */
  link() {
    const q = new URLSearchParams(), { sel, view } = this, R = this.replaying(), T = this.trip(), f = n => Math.round(n); if (R) { q.set('t', f(R.t)); q.set('from', R.src); }
    if (T.trip || T.shown && T.from && T.to) { q.set('trip', T.from.key + '~' + T.to.key); } else if (sel.train) { q.set('train', sel.train.id); q.set('line', sel.train.route); if (sel.cab) q.set('view', 'cab'); else if (sel.ride) q.set('view', 'ride'); } else if (sel.place) q.set('station', sel.place.key); else if (sel.line) q.set('line', sel.line);
    if (!sel.ride && !sel.cab) q.set('cam', [f(view.x), f(view.z), f(view.dist), view.yaw.toFixed(2), view.pitch.toFixed(2)].join('~')); if (this.dug()) q.set('u', 1); return location.href.split('#')[0] + '#' + q;
  }
  async share() {
    const url = this.link(), local = /^(localhost|127\.|\[::1\])/.test(location.hostname); let ok = false; try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'Subway in 3D', url }); return; } await navigator.clipboard.writeText(url); ok = true; } catch (e) { if (e.name === 'AbortError') return; } if (!ok) { const t = this.el('textarea'); t.value = url; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
    this.toast(!ok ? 'The link couldn’t be copied. Copy it from here: ' + url : local ? 'Link copied. It works on this computer only, until the site is online.' : 'Link copied.');
  }
  async openLink() {
    const h = location.hash.slice(1); if (!h.includes('=')) return false; const q = new URLSearchParams(h), { sel } = this, train = q.get('train'), line = q.get('line'), num = (q.get('cam') || '').split('~').map(Number); let said = false; const t = +q.get('t');
    if (t) { await this.openTime(q.get('from'), t); const R = this.replaying(); if (!R || R.src !== q.get('from') || t < R.min || t > R.max) { this.toast('That replay moment isn’t saved here any more.'); said = true; } else { R.playing = false; for (let i = 0; i < 40 && (R.loading || !this.net.trains.size); i++) await new Promise(r => setTimeout(r, 150)); } }
    if (q.get('trip')) { const [a, b] = q.get('trip').split('~').map(k => this.place(k)); if (a && b) this.trip().open(a, b); }
    else if (train) { const T = this.net.trains.get(train); if (T) { this.pickTrain(T, { ride: q.get('view') === 'ride', dist: q.get('view') ? 120 : 420 }); if (q.get('view') === 'cab') this.cab(true); } else { const soon = this.net.liveTrips?.some(x => x.id === train); if (!said) this.toast('That ' + (line ? this.badge(line) + ' ' : '') + 'train ' + (soon ? 'hasn’t started its trip yet.' : 'has finished its trip.')); if (line && this.net.byRoute[line]) this.wholeLine(line); } }
    else if (q.get('station')) { const p = this.place(q.get('station')); if (p) this.pickPlace(p); } else if (line && this.net.byRoute[line]) this.wholeLine(line);
    if (num.length === 5 && num.every(Number.isFinite)) this.flyTo({ ...(sel.train && this.net.trains.has(train) ? {} : { x: num[0], z: num[1] }), dist: Math.min(52000, Math.max(22, num[2])), yaw: num[3], pitch: Math.min(1.54, Math.max(.13, num[4])) }, 1200); if (q.get('u')) this.setDig(true); return true;
  }
  /* replay highlights */
  async highlights() {
    const { $, el } = this; $('hl').hidden = true; let l = []; try { const r = await fetch('api/highlights'); if (r.ok) l = await r.json(); } catch { /* nothing to jump to */ } const R = this.replaying(); if (!R || R.src !== 'recorded') return; const N = this.net, m = s => s < 90 ? Math.round(s) + ' s' : Math.round(s / 60) + ' min', word = { gap: ['Biggest gap', h => m(h.len) + ' between trains'], bunch: ['Closest bunching', () => 'trains about a minute apart'], delay: ['Longest delay', h => 'no movement for ' + m(h.len)] };
    $('hl').replaceChildren(...(l.length ? l.map(h => { const b = el('button', 'hlb'), s = el('span'); s.append(this.bullet(h.line), ' ' + word[h.kind][1](h) + ', ' + N.stations[h.stop].name); b.append(el('b', '', word[h.kind][0]), s); b.onclick = () => { const R = this.replaying(); if (!R) return; R.t = Math.max(R.min, h.at + (h.kind === 'gap' ? h.len / 2 : 0)); R.moved = true; R.playing = true; R.speed = 10; this.pickPlace(N.placeOf.get(h.stop), 1500); }; return b; }) : [el('p', '', 'No unusual gaps, bunching or delays in what has been saved so far.')])); $('hl').hidden = false;
  }
  /* first visit */
  tip(i) {
    const { $ } = this, T = ['Tap any train to see where it’s going. Then ride along, or sit in the driver’s seat.', 'Find takes you to any station or line. Trip works out how to get somewhere, using the trains on the map.', 'Drag to move, scroll or pinch to zoom, and right-drag or twist to turn.']; this.gi = i; if (i >= T.length) { $('guide').hidden = true; store.set('seen', 1); return; } $('guide').hidden = false; $('gt').textContent = T[i]; $('gc').textContent = i + 1 + ' of ' + T.length; $('gn').textContent = i === T.length - 1 ? 'Done' : 'Next'; $('gs').hidden = i === T.length - 1;
  }
  welcome() { if (!store.get('seen', 0)) this.tip(0); }
}
