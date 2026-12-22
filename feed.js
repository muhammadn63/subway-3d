// Reads the MTA's eight subway feeds and boils them down to what the map needs.
import bindings from 'gtfs-realtime-bindings';
const { FeedMessage } = bindings.transit_realtime;
const BASE = process.env.MTA_BASE || 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/';
const FEEDS = ['nyct%2Fgtfs', 'nyct%2Fgtfs-ace', 'nyct%2Fgtfs-bdfm', 'nyct%2Fgtfs-g', 'nyct%2Fgtfs-jz', 'nyct%2Fgtfs-nqrw', 'nyct%2Fgtfs-l', 'nyct%2Fgtfs-si'];
const num = v => v == null ? 0 : Number(v);
const RENAME = { SS: 'SI', '5X': '5' }; // feed names that differ from the timetable's

export function parse(buf) {
  const msg = FeedMessage.decode(buf), vehicles = new Map(), trains = [];
  for (const e of msg.entity) if (e.vehicle?.trip?.tripId) vehicles.set(e.vehicle.trip.tripId, e.vehicle);
  for (const e of msg.entity) {
    const u = e.tripUpdate; if (!u?.trip?.tripId) continue;
    const v = vehicles.get(u.trip.tripId);
    const stops = u.stopTimeUpdate.map(s => [s.stopId, num(s.departure?.time) || num(s.arrival?.time), num(s.arrival?.time) || num(s.departure?.time)]).filter(s => s[0] && s[1]);
    if (!stops.length) continue;
    const r = u.trip.routeId;
    const o = /^(-?\d{6})_/.exec(u.trip.tripId); // the trip id opens with its departure time, in hundredths of a minute after midnight
    trains.push({
      id: 'live' + (u.trip.startDate || '') + u.trip.tripId, r: RENAME[r] || r,
      date: u.trip.startDate || '', start: o ? Math.round(o[1] * .6) : null,
      run: !!v, // a vehicle entry means a real train is assigned; it may still be waiting to leave
      stopped: !!v && v.currentStatus === 1 && !!v.stopId && v.stopId === stops[0][0], stops
    });
  }
  return { at: num(msg.header.timestamp), trains };
}

let cache = null, busy = null;
const last = new Map(); // keep a feed's last good answer if one request fails
async function pull() {
  await Promise.all(FEEDS.map(async f => {
    try {
      const r = await fetch(BASE + f, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw Error(r.status);
      last.set(f, parse(new Uint8Array(await r.arrayBuffer())));
    } catch (e) { console.error('feed', f, e.message); }
  }));
  const t = Date.now() / 1000, good = [...last.values()].filter(d => t - d.at < 300);
  if (!good.length) throw Error('No MTA feed answered');
  return { at: Math.max(...good.map(d => d.at)), trains: good.flatMap(d => d.trains) };
}
export async function live() {
  if (cache && Date.now() - cache.t < 12000) return cache.d;
  busy ||= pull().then(d => (cache = { t: Date.now(), d }, d)).finally(() => busy = null);
  return busy;
}
export async function handler(req, res) {
  res.setHeader('content-type', 'application/json');
  try { const d = await live(); res.setHeader('cache-control', 'public, max-age=5, s-maxage=12'); res.statusCode = 200; res.end(JSON.stringify(d)); }
  catch (e) { res.setHeader('cache-control', 'no-store'); res.statusCode = 503; res.end(JSON.stringify({ error: e.message })); }
}
