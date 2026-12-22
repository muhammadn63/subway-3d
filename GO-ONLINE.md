# Put it online

Nothing here is published for you. The app needs no keys: your server talks to the MTA and the weather service, and the page only talks to your server.

## Which kind of host?

| | Replay of real trains | Notes |
| --- | --- | --- |
| A host that runs Node all the time (Render, Railway, Fly) | Yes, with a persistent disk | Usually a small monthly cost for the disk |
| Vercel | No, timetable replay only | It can't keep files |

## Steps

1. Make a free account at github.com and create an empty private repository.
2. In Terminal: `cd ~/Desktop/subway-3d`, then the two lines GitHub shows under "push an existing repository".
3. On your host, choose "New web service" and pick that repository.
4. **Node host:** build command `npm install`, start command `npm start`. Add a disk, and set `HISTORY_DIR` to its folder.
   **Vercel:** framework "Other", leave everything else alone.
5. Open the address it gives you. The top bar should say Live within a few seconds.

## Before you share it

- `history/` is never uploaded: git ignores it.
- If you ever add a service that needs a key, put it in the host's environment settings and read it in a server file with `process.env`. Never in `public/`.
- Open-Meteo's free service is for non-commercial use. Read the MTA's data terms, and don't use its logo.
- Location ("Near me") only works on https addresses or on your own computer.
