// Elevators and escalators that are out of service now, from the MTA's public status files. No key needed.
const BASE = process.env.MTA_BASE || 'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/', EVERY = 300000;
const yes = v => v === 'Y' || v === true, ids = v => String(v || '').split(/[\/,\s]+/).map(s => s.slice(0, 3)).filter(s => /^[A-Z0-9]{3}$/.test(s));

export function parseOutages(list, equipment = []) {
  const where = new Map(equipment.map(e => [e.equipmentno, ids(e.elevatorsgtfsstopid)]));
  return list.filter(o => o.equipment && !yes(o.isupcomingoutage)).map(o => ({
    id: o.equipment, kind: o.equipmenttype === 'ES' ? 'escalator' : 'elevator', station: o.station || '', lines: String(o.trainno || '').split('/').filter(Boolean),
    stops: where.get(o.equipment) || [], serving: o.serving || '', back: o.estimatedreturntoservice || '', why: o.reason || ''
  }));
}
let cache = null, busy = null, kit = null;
const get = async f => { const r = await fetch(BASE + f, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw Error(f + ' ' + r.status); return r.json(); };
async function pull() {
  if (!kit || Date.now() - kit.t > 86400000) try { kit = { t: Date.now(), d: await get('nyct%2Fnyct_ene_equipments.json') }; } catch (e) { console.error('elevators', e.message); }
  return { at: Math.floor(Date.now() / 1000), outages: parseOutages(await get('nyct%2Fnyct_ene.json'), Array.isArray(kit?.d) ? kit.d : []) };
}
export async function outagesHandler(req, res) {
  res.setHeader('content-type', 'application/json');
  try { if (!cache || Date.now() - cache.t > EVERY) { busy ||= pull().then(d => cache = { t: Date.now(), d }).finally(() => busy = null); await busy; } res.setHeader('cache-control', 'public, max-age=60'); res.statusCode = 200; res.end(JSON.stringify(cache.d)); }
  catch (e) { res.setHeader('cache-control', 'no-store'); res.statusCode = 503; res.end(JSON.stringify({ error: e.message })); }
}
