// Poki SDK wrapper. Every call is safe when the SDK is missing (ad blocker, local dev, other hosts):
// the game just carries on without ads.
import { setAdMute } from "./audio";

const sdk = () => (typeof window !== "undefined" ? window.PokiSDK : undefined);
let ready = null;
let inGameplay = false;
let adListeners = new Set();
let adShowing = false;

const setAd = (v) => {
  adShowing = v;
  setAdMute(v);
  adListeners.forEach((fn) => fn(v));
};

export const poki = {
  /** Call once at startup. Never blocks the game, even if init fails. */
  init() {
    if (ready) return ready;
    // the SDK script loads async; wait for it a little, never more than 3 s
    const waitSdk = new Promise((res) => {
      const t0 = Date.now();
      const tick = () => (sdk() || Date.now() - t0 > 3000 ? res(sdk()) : setTimeout(tick, 100));
      tick();
    });
    ready = waitSdk.then((s) =>
      s
        ? s
            .init()
            .catch(() => {})
            .then(() => true)
        : false,
    );
    return ready;
  },
  loadingFinished() {
    poki.init().then(() => sdk()?.gameLoadingFinished?.());
  },
  gameplayStart() {
    if (inGameplay || adShowing) return;
    inGameplay = true;
    sdk()?.gameplayStart?.();
  },
  gameplayStop() {
    if (!inGameplay) return;
    inGameplay = false;
    sdk()?.gameplayStop?.();
  },
  /** A natural break before the next match. Poki decides if an ad actually shows. Resolves when it's ok to play. */
  async commercialBreak() {
    const s = sdk();
    if (!s?.commercialBreak) return;
    poki.gameplayStop();
    try {
      await s.commercialBreak(() => setAd(true));
    } catch {
      /* no ad, carry on */
    } finally {
      setAd(false);
    }
  },
  /** Optional ad for a reward. Resolves true only if the player watched it. */
  async rewardedBreak() {
    const s = sdk();
    if (!s?.rewardedBreak) return false;
    poki.gameplayStop();
    try {
      const ok = await s.rewardedBreak({ size: "small", onStart: () => setAd(true) });
      return ok === true;
    } catch {
      return false;
    } finally {
      setAd(false);
    }
  },
  /** Is the rewarded-ad offer worth showing? (only where the SDK is present) */
  hasAds: () => !!sdk()?.rewardedBreak,
  onAd(fn) {
    adListeners.add(fn);
    return () => adListeners.delete(fn);
  },
  isAdShowing: () => adShowing,
};

// Keys: no input while an ad plays, and Space / arrows never scroll the Poki page around the game.
// (Mouse-wheel scrolling of the page is stopped with overscroll-behavior in CSS, so our own lists still scroll.)
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (adShowing) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName)) e.preventDefault();
    },
    { capture: true },
  );
}
