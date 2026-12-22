# Train accuracy

**These numbers come from simulated service, not the real MTA feed.** Trains run late, early, skip stops and get held; the fake feed drops stops and wobbles its predictions the way the real one does. To measure the real feed, run `npm run check` (30 minutes) on a computer that can reach it. It writes `accuracy-report.txt` with before and after numbers by line.

## The cause

The feed drops a stop as soon as the train leaves it. The old version took the "next stop" from where the *feed* expected the train, but drew the train where it had got to *on screen*, often behind that. So a train drawn before a station could already show the one after it. Express trips were also squeezed into the nearest timetable pattern, which added or lost stops.

Now each train carries one itinerary, built from its own stop list. The drawing drives towards its first stop and every panel reads the same list. A stop the feed has dropped stays on the list until the drawn train has served it.

Overlaps came from three things: nothing kept trains apart, lines that never share track were drawn on top of each other, and junctions let two trains in at once. Trains now follow at a distance, separate lines run side by side, and one train at a time holds a junction.

## Before and after

Four half hours (weekday 8 AM and 5 PM, weekday 2 AM, Saturday 2 PM), every train checked every 15 seconds. Moving backward, panels disagreeing and platform trains not showing "Now": 0 before and after. Jumps: 8 before, 0 after.

| Line | Checks | Wrong next stop: before | after | Overlaps: before | after |
|---|---|---|---|---|---|
| 1 | 9,217 | 748 | 0 | 81 | 0 |
| 2 | 11,645 | 998 | 0 | 443 | 0 |
| 3 | 6,813 | 649 | 0 | 443 | 0 |
| 4 | 9,904 | 934 | 0 | 1,159 | 0 |
| 5 | 9,001 | 603 | 0 | 216 | 0 |
| 6 | 11,436 | 1,215 | 0 | 423 | 0 |
| 7 | 10,236 | 1,126 | 0 | 511 | 0 |
| A | 11,852 | 674 | 0 | 503 | 0 |
| **All** | 170,186 | 15,031 | 0 | 7,730 | 0 |
| B | 5,153 | 334 | 0 | 530 | 0 |
| C | 4,855 | 412 | 0 | 176 | 0 |
| D | 8,700 | 554 | 0 | 384 | 0 |
| E | 7,007 | 595 | 0 | 775 | 0 |
| F | 12,228 | 1,071 | 0 | 225 | 0 |
| FS | 489 | 49 | 0 | 9 | 0 |
| G | 3,837 | 294 | 0 | 190 | 0 |
| GS | 248 | 21 | 0 | 0 | 0 |
| H | 525 | 31 | 0 | 1 | 0 |
| J | 5,525 | 457 | 0 | 83 | 0 |
| L | 7,448 | 895 | 0 | 10 | 0 |
| M | 5,656 | 550 | 0 | 443 | 0 |
| N | 7,254 | 747 | 0 | 351 | 0 |
| Q | 7,366 | 722 | 0 | 322 | 0 |
| R | 8,416 | 907 | 0 | 89 | 0 |
| SI | 2,337 | 153 | 0 | 2 | 0 |
| W | 2,237 | 234 | 0 | 359 | 0 |
| Z | 801 | 58 | 0 | 2 | 0 |

## What it costs

Holding trains apart moves some of them: the typical drawn position is about 70 to 95 m from the simulated truth, and in rush hour one train in ten is more than half a kilometre behind it. Arrival times are never changed.
