# Subway in 3D

The New York City subway in 3D, with every train on its real track.

## Run it on your computer

You need Node 20 or newer (nodejs.org).

    npm install
    npm start

Open http://localhost:3000. The dot in the top bar turns green and says "Live" once the MTA feeds answer. If they don't, the map runs on the timetable and keeps retrying.

## Put it online

**Vercel:** push this folder to a GitHub repository, then import it at vercel.com. Choose "Other" as the framework and leave the rest alone. `public/` is served as the site and `api/trains.js` runs the live feed.

**Render, Railway, Fly or any Node host:** build command `npm install`, start command `npm start`. The port comes from `PORT`.

A purely static host (GitHub Pages) also works, but only in timetable mode.

## What's inside

| File | Job |
| --- | --- |
| `feed.js` | Fetches the eight MTA subway feeds and returns small JSON, cached for 12 seconds |
| `alerts.js` | Fetches the MTA's service alerts and keeps the current ones |
| `recorder.js` | Saves every train's position every 30 seconds for the time machine |
| `server.js` | Plain Node web server |
| `api/` | The same train and alert feeds, for Vercel |
| `public/js/net.js` | Timetable, track positions, live train matching |
| `public/js/world.js` | Ground, streets, viaducts, buildings |
| `public/js/replay.js` | Plays recordings and the timetable back |
| `public/js/sky.js` | Where the sun is, and how light it is |
| `public/js/main.js` | Trains, camera, labels, panels, shortcuts |
| `public/data/net.json` | Stations, track shapes and timetable (MTA GTFS, December 2026) |
| `public/data/city.json` | Coastline, parks, streets, buildings |

`npm test` checks the feed reader and train positions.

## Time machine recordings

While `npm start` is running, positions are saved to `history/`, about 25 MB a day. Files older than 48 hours are deleted. Nothing is recorded while the server is off.

Vercel can't keep files, so there the time machine replays the timetable only. To record online, use a host that runs `npm start` all the time and has a persistent disk, and set `HISTORY_DIR` to a folder on it.

## Good to know

- The bundled timetable runs through 15 May 2027. After that, timetable mode reuses the normal weekday and weekend patterns. Live mode is unaffected unless the MTA changes routes.
- Buildings outside part of Lower Manhattan are stand-ins, not real footprints.
- Data: MTA (GTFS and GTFS-realtime), NYC Department of City Planning, US Census Bureau, deck.gl sample buildings. 3D library: three.js (MIT). Check the MTA's data terms before a public launch, and don't use its logo.
