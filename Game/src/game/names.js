// Player names for online rooms: preset fun names + a profanity filter (Poki requires one for typed names).
// The word list is deliberately short and matched after "leetspeak" clean-up; swap in Poki's list when we get SDK access.

const ADJ = ["Swift", "Mighty", "Lucky", "Turbo", "Golden", "Sneaky", "Super", "Rapid", "Cool", "Fierce", "Jolly", "Brave", "Royal", "Cosmic", "Silent", "Wild"];
const NOUN = ["Tiger", "Falcon", "Panther", "Hawk", "Wolf", "Lion", "Cobra", "Rhino", "Shark", "Eagle", "Bison", "Fox", "Yak", "Comet", "Bat", "Stump"];

export const randomName = () =>
  `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]} ${10 + Math.floor(Math.random() * 90)}`;

// lower-case roots; anything containing one of these (after clean-up) is blocked
const BLOCK = [
  "fuck", "fuk", "fck", "shit", "bitch", "bastard", "cunt", "dick", "cock", "pussy", "slut", "whore", "fag", "nigg", "nigga",
  "retard", "rape", "porn", "sex", "nazi", "hitler", "penis", "vagina", "boob", "tits", "anal", "asshole", "arse", "wank",
  "twat", "jerk off", "cum", "dildo", "kill yourself", "kys",
  // Hindi / Hinglish
  "chutiya", "chutia", "madarchod", "mc", "bc", "behenchod", "bhenchod", "bhosdi", "bhosda", "gandu", "gaand", "lund", "lauda", "loda",
  "randi", "harami", "kutta", "kamina", "chod", "jhant", "tatti", "saala", "sala",
];
// short roots that are only bad as a whole word (so "Mc Lion" is blocked but "McQueen"-style words are not)
const WHOLE = new Set(["mc", "bc", "cum", "sala", "anal", "kys", "fag"]);

const LEET = { 0: "o", 1: "i", 2: "z", 3: "e", 4: "a", 5: "s", 6: "g", 7: "t", 8: "b", 9: "g", "@": "a", $: "s", "!": "i", "|": "i", "+": "t" };

function clean(s) {
  return String(s)
    .toLowerCase()
    .split("")
    .map((c) => LEET[c] ?? c)
    .join("")
    .replace(/(.)\1{2,}/g, "$1$1"); // "fuuuuck" -> "fuuck"
}

export function isBadName(name) {
  const c = clean(name);
  const squashed = c.replace(/[^a-z]/g, "");
  const words = c.split(/[^a-z]+/).filter(Boolean);
  return BLOCK.some((w) => {
    const root = w.replace(/[^a-z]/g, "");
    if (WHOLE.has(w)) return words.includes(root);
    return squashed.includes(root) || squashed.includes(root.replace(/(.)\1/g, "$1"));
  });
}

/** Trim, keep letters/numbers/spaces, max 14 chars. Returns {name, ok}. */
export function tidyName(raw) {
  const name = String(raw)
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 14);
  return { name, ok: name.length >= 2 && !isBadName(name) };
}

/** What other players see: a filtered name, never a bad one. */
export const safeName = (raw) => {
  const t = tidyName(raw);
  return t.ok ? t.name : "Player";
};
