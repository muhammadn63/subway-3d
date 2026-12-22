# Progress

All eight phases are built.

## Not yet proven
- The real MTA feed, elevator feed and weather service: run `npm run feeds`, then `npm run check`.
- Frame rate on a real graphics card.
- How the voice and sounds actually sound.

## Known problems
- Holding trains apart puts some behind their true place in rush hour (see ACCURACY.md).
- One spot near Canal St has two lines crossing at the same height; the junction rules keep trains from meeting there.
- Trips cover the subway and Staten Island Railway only, not walking between separate stations, buses or the ferry.
- Recorded replays hold positions, not arrival times or signals.

## Choices made
- D is the driver's view and T is Trip, as asked, so the time machine moved from T to M. V still works for the driver's view.
- Planned work is listed but doesn't get amber edges; only things happening now do.
- "Now" means standing at the platform. A train under 45 seconds away says "<1 min".
- New Jersey is a pale outline that fades out, not a full model.
- Doors open on both sides.
