// New York's weather now, from Open-Meteo (free, no key, CC BY 4.0). It is a model's estimate for the hour, not a reading.
const URL_ = process.env.WEATHER_URL || 'https://api.open-meteo.com/v1/forecast?latitude=40.73&longitude=-73.94&current=temperature_2m,weather_code,precipitation,rain,showers,snowfall,cloud_cover,visibility,wind_speed_10m,wind_direction_10m&temperature_unit=fahrenheit&wind_speed_unit=mph';

// 0 to 1 amounts of rain, snow and fog, from the standard weather codes
export function sky(c) {
  const k = c.weather_code ?? 0, o = { rain: 0, snow: 0, fog: 0, cloud: Math.min(1, (c.cloud_cover ?? 0) / 100) }, amt = c.precipitation || 0;
  if (k === 45 || k === 48) o.fog = 1; else if (k >= 51 && k <= 57) o.rain = .25; else if (k >= 61 && k <= 67) o.rain = [.4, .7, 1][k >= 66 ? 1 : (k - 61) >> 1]; else if (k >= 71 && k <= 77) o.snow = k === 77 ? .35 : [.35, .65, 1][(k - 71) >> 1]; else if (k >= 80 && k <= 82) o.rain = [.4, .7, 1][k - 80]; else if (k === 85 || k === 86) o.snow = k === 86 ? 1 : .6; else if (k >= 95) o.rain = 1;
  if (o.rain) o.rain = Math.min(1, Math.max(o.rain, amt / 8)); if (c.visibility < 4000 && !o.snow) o.fog = Math.max(o.fog, 1 - c.visibility / 4000);
  o.name = o.snow ? 'Snow' : k >= 95 ? 'Thunderstorm' : o.rain ? o.rain < .3 ? 'Drizzle' : 'Rain' : o.fog > .4 ? 'Fog' : o.cloud > .8 ? 'Cloudy' : o.cloud > .3 ? 'Partly cloudy' : 'Clear'; return o;
}
let cache = null, busy = null;
async function pull() { const r = await fetch(URL_, { signal: AbortSignal.timeout(9000) }); if (!r.ok) throw Error('weather ' + r.status); const c = (await r.json()).current; if (!c || typeof c.temperature_2m !== 'number') throw Error('weather: unexpected answer'); return { at: Math.floor(Date.now() / 1000), temp: Math.round(c.temperature_2m), wind: Math.round(c.wind_speed_10m || 0), from: c.wind_direction_10m || 0, ...sky(c) }; }
export async function weatherHandler(req, res) {
  res.setHeader('content-type', 'application/json');
  try { if (!cache || Date.now() - cache.t > 600000) { busy ||= pull().then(d => cache = { t: Date.now(), d }).finally(() => busy = null); await busy; } res.setHeader('cache-control', 'public, max-age=300, s-maxage=600'); res.statusCode = 200; res.end(JSON.stringify(cache.d)); }
  catch (e) { res.setHeader('cache-control', 'no-store'); res.statusCode = 503; res.end(JSON.stringify({ error: e.message })); }
}
