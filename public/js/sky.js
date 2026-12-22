// Where the sun is over New York, and the colours that go with it.
const R = Math.PI / 180;
export function sun(t, lat = 40.73, lon = -73.94) { // t in unix seconds; good to a fraction of a degree
  const d = t / 86400 - 10957.5, g = (357.529 + .98560028 * d) * R, q = 280.459 + .98564736 * d, L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * R, e = 23.439 * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L)), H = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra, f = lat * R;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H));
  return { alt: alt / R, az: (az / R + 360) % 360 };
}
const step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
// how much of each palette to use, and the light's direction and strength
export function light(t) {
  const { alt, az } = sun(t), night = 1 - step(-7, -.5, alt), day = step(1, 11, alt), dusk = Math.max(0, 1 - night - day), moon = alt < -3.2, a = (moon ? 48 : Math.max(9, alt)) * R, z = (moon ? 215 : az) * R;
  return { alt, night, day, dusk, dir: [Math.sin(z) * Math.cos(a), Math.sin(a), -Math.cos(z) * Math.cos(a)], power: moon ? step(-3.2, -7, alt) : step(-3, 3, alt) };
}
