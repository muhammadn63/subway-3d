// npm run feeds: does each outside service answer, and does its answer look right? Takes a few seconds.
import { live } from './feed.js'; import { alertsHandler } from './alerts.js'; import { outagesHandler } from './outages.js'; import { weatherHandler } from './weather.js';
const ask = h => new Promise(ok => { let b = ''; const r = { statusCode: 200, setHeader() {}, writeHead(c) { this.statusCode = c; return this; }, end(x) { try { b = JSON.parse(x); } catch { b = null; } ok([this.statusCode, b]); } }; h({ headers: {}, url: '/' }, r); });
const line = (n, good, note) => console.log((good ? 'OK    ' : 'FAIL  ') + n.padEnd(12) + note);
try { const d = await live(); line('Trains', d.trains.length > 0, d.trains.length + ' trips in the live feed'); } catch (e) { line('Trains', false, e.message); }
{ const [c, d] = await ask(alertsHandler); line('Alerts', c === 200 && Array.isArray(d?.alerts), c === 200 ? d?.alerts?.length + ' alerts' : d?.error || 'error ' + c); }
{ const [c, d] = await ask(outagesHandler), l = d?.outages || []; line('Elevators', c === 200 && l.length > 0, c === 200 ? l.length + ' outages, ' + l.filter(o => o.stops.length).length + ' tied to a station by its code' : d?.error || 'error ' + c); }
{ const [c, d] = await ask(weatherHandler); line('Weather', c === 200, c === 200 ? d.temp + '°F, ' + d.name : d?.error || 'error ' + c); }
process.exit(0);
