// Reads the MTA's service alerts and keeps the ones in effect right now.
import bindings from 'gtfs-realtime-bindings';
const { FeedMessage } = bindings.transit_realtime;
const BASE = process.env.MTA_BASE || 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';
const LINES = new Set(['1', '2', '3', '4', '5', '6', '7', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'J', 'L', 'M', 'N', 'Q', 'R', 'W', 'Z', 'GS', 'FS', 'H', 'SI']);
const line = r => ({ SS: 'SI', SIR: 'SI', '5X': '5', '6X': '6', '7X': '7', FX: 'F' }[r] || r);
// The plain version of an alert often loses its line breaks, so use the formatted one when it has more
const pick = (t, ...langs) => { const l = t?.translation || []; for (const g of langs) { const f = l.find(x => (x.language || 'en') === g); if (f?.text) return f.text; } return l[0]?.text || ''; };
const words = t => { const a = plain(pick(t, 'en')), b = plain(pick(t, 'en-html')); return (b.match(/\n/g) || []).length > (a.match(/\n/g) || []).length ? b : a; };
const plain = s => s.replace(/<li[^>]*>/gi, '\n• ').replace(/<br\s*\/?>|<\/(p|div|ul|ol|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&rsquo;/g, '’').replace(/([a-z\d)\]])[ \t]{2,}(?=[A-Z\[])/g, '$1\n').replace(/[ \t]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
const num = v => v == null ? 0 : Number(v);

export function parseAlerts(buf, now = Date.now() / 1000) {
  const msg = FeedMessage.decode(buf), out = [];
  for (const e of msg.entity) {
    const a = e.alert; if (!a || e.isDeleted) continue;
    const spans = (a.activePeriod || []).map(p => [num(p.start), num(p.end) || Infinity]), on = spans.find(p => p[0] <= now && now < p[1]);
    if (spans.length && !on) continue;
    const routes = new Set(), stops = new Set();
    for (const i of a.informedEntity || []) {
      const r = line(i.routeId || i.trip?.routeId || ''); if (LINES.has(r) && (!i.agencyId || i.agencyId === 'MTASBWY')) routes.add(r);
      if (i.stopId && (!i.agencyId || i.agencyId === 'MTASBWY')) stops.add(i.stopId.slice(0, 3));
    }
    const title = words(a.headerText); if (!routes.size || !title) continue;
    out.push({ id: e.id, planned: /planned_work/.test(e.id), routes: [...routes], stops: [...stops], title, text: words(a.descriptionText).slice(0, 1500), until: on && on[1] !== Infinity ? on[1] : null });
  }
  return { at: num(msg.header.timestamp) || now, alerts: out.sort((a, b) => a.planned - b.planned) };
}
let cache = null, busy = null;
async function pull() {
  for (const f of ['camsys%2Fsubway-alerts', 'camsys%2Fall-alerts']) try {
    const r = await fetch(BASE + f, { signal: AbortSignal.timeout(10000) }); if (!r.ok) throw Error(r.status); return parseAlerts(new Uint8Array(await r.arrayBuffer()));
  } catch (e) { console.error('alerts', f, e.message); }
  throw Error('No alerts feed answered');
}
export async function alertsHandler(req, res) {
  res.setHeader('content-type', 'application/json');
  try {
    if (!cache || Date.now() - cache.t > 45000) { busy ||= pull().then(d => cache = { t: Date.now(), d }).finally(() => busy = null); await busy; }
    res.setHeader('cache-control', 'public, max-age=20, s-maxage=45'); res.statusCode = 200; res.end(JSON.stringify(cache.d));
  } catch (e) { res.setHeader('cache-control', 'no-store'); res.statusCode = 503; res.end(JSON.stringify({ error: e.message })); }
}
