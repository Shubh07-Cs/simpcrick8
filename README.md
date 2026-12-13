# SimpCrick8 — Arcade Cricket

A one-tap arcade cricket game. Watch the bowler run in, read the delivery, and **tap (or press Space) when the ball reaches the glowing ring**.

## How timing works
| Your timing | Result |
|---|---|
| Perfect | SIX 🔥 |
| Great | FOUR |
| Good | 1–2 runs |
| Edge | 1 run — or caught! |
| Miss | Dot ball — or bowled if it was hitting the stumps |

Deliveries change every ball: good length, fast, **slower ball** (same run-up, arrives late), **yorker** and **bouncer**.
Hit boundaries to fill the **Power Meter** — when it's full you get a golden **Super Ball** with a much bigger timing window.

## Modes
- **Quick Match** — pick a team and difficulty, chase a target.
- **2 Player** — same-device duel: Player 1 sets a target, Player 2 chases.
- Tournament — coming next.

Progress (best score, wins, last 5 matches) is saved in the browser. No login, no server needed.

## Run it
```bash
cd Game
npm install
npm run dev      # play at http://localhost:5173
npm run build    # production build in Game/dist
```

## Project layout
```
Game/src/
  game/        engine (rules & timing), teams, sounds, saved stats
  components/  PitchView (animated canvas pitch), Icon
  screens/     Menu, Team select, 2-Player setup, Stats, Match
Backend/       old score-history API (not used by the new game)
```
