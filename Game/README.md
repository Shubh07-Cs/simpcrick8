# SimpCrick8 (game)

A one-tap arcade cricket game for the browser, built with React 19 + Vite 6.
Everything runs in the player's browser: no account, no login, progress is saved in `localStorage`.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/ (about 1.2 MB, works from any folder)
npm run lint
```

## Modes

| Mode | Where | Notes |
|---|---|---|
| Quick Match | Menu | Pick your team + opponent (clubs or countries), 1–3 overs, Easy / Medium / Hard |
| Tournament | Menu | Group of 4 → semi-final → final |
| Endless | Menu | Bat until you're out, balls get faster |
| Daily Challenge | Menu | Same seeded balls for everyone each day |
| Tutorial | Menu banner / Help | 4 steps: timing, direction, loft, defence |
| Pass & Play Duel | Friends | 2 players, one device |
| Party Tournament | Friends | 3–4 players, one device, league or knockout + final |
| Challenge Code | Friends | Play, share a code; a friend on another device faces the same balls |
| Online Room | Friends | Up to 8 players race live on the same balls (Poki Netlib, peer-to-peer) |

## Controls

- **Touch:** tap the side you want to hit (left / middle / right), swipe up = loft, swipe down = defend, LOFT button toggles lofting.
- **Keyboard:** ← ↑ → (or A W D) = direction, Shift = loft, ↓ / S = defend, L = toggle LOFT, **Space / P / Esc = pause**.
- Easy mode picks the shot for you: just time it.

## Code map

```
src/
  App.jsx                 screen switching (no router: works inside game-portal iframes)
  screens/                Menu + setup screens (Screens.jsx), MatchScreen, Tournament, Friends, Online, Progress (shop/missions)
  components/PitchView    the canvas: ball flight, batter/bowler (characters.js), effects, input
  game/engine.js          deliveries, timing judgement, shot outcomes, captain AI, targets
  game/progression.js     coins, XP, missions, daily challenge
  game/friends.js         challenge codes + party tournament logic
  game/online.js          online rooms on @poki/netlib (no server of our own)
  game/names.js           preset names + name filter for online play
  game/storage.js         save data (localStorage, safe if storage is blocked)
  game/poki.js            Poki SDK: ads, gameplay events (safe without the SDK)
  game/shop.js            everything you can buy
```

## Testing helpers (dev / test builds only)

These are stripped from `npm run build`:

- `?localnet` links browser tabs on the same computer, so online rooms can be tested offline.
- `?debug` exposes the match state as `window.__sc8` and the room as `window.__online` for automated tests.
  To use them on a built copy: `npx vite build --mode test`.

## Poki SDK

`game/poki.js` wraps the Poki SDK (loaded async in `index.html`). Every call is safe without the SDK, so the game
also runs on other hosts and with ad blockers.

- `gameLoadingFinished` when the loading screen ends.
- `gameplayStart` / `gameplayStop` whenever a match is actually being played (pause, breaks and results stop it).
- `commercialBreak` before every match start (Poki decides if an ad shows). Never before an online race or the tutorial.
- `rewardedBreak`: "All out? Watch an ad for one more wicket" in Quick Match, Tournament and Endless, once per match.
- During any ad: all sound is suspended and taps/keys are blocked. Space and arrow keys never scroll the host page.

## Shop

Bats, balls, ball trails, six celebrations ("Six FX"), kits (helmet, pads, gloves) and stadiums, all in `game/shop.js`.
The shop shows a live preview (`components/LoadoutPreview.jsx`) drawn with the same code as the match
(`components/characters.js`, `components/fx.js`), so what you see is exactly what you get.

## Still to do

- [ ] Replace the name filter list in `game/names.js` with Poki's list once we have SDK access.
