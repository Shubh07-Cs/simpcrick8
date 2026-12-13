// Things players can unlock with coins. The first item of each list is free.
export const BATS = [
  { id: "classic", name: "Classic Willow", price: 0, body: "#FFE066", edge: "#805600", stripe: "#FFB52E", grip: "#0B0F3A" },
  { id: "crimson", name: "Crimson Blade", price: 150, body: "#E8364F", edge: "#7A1020", stripe: "#FFE066", grip: "#0B0F3A" },
  { id: "ocean", name: "Ocean Breeze", price: 250, body: "#2BA3E8", edge: "#0B4F80", stripe: "#FFFFFF", grip: "#0B0F3A" },
  { id: "neon", name: "Neon Smash", price: 400, body: "#3ED6B5", edge: "#0B6B55", stripe: "#E8FF4D", grip: "#7C3AED" },
  { id: "carbon", name: "Carbon Pro", price: 600, body: "#2E3248", edge: "#0B0F3A", stripe: "#E8364F", grip: "#E8364F" },
  { id: "lava", name: "Lava Rock", price: 800, body: "#3A1A12", edge: "#120604", stripe: "#FF6A00", grip: "#FF6A00", glow: "rgba(255,106,0,0.4)" },
  { id: "galaxy", name: "Galaxy", price: 1000, body: "#2B1B6B", edge: "#0E0830", stripe: "#B794FF", grip: "#3ED6B5", glow: "rgba(183,148,255,0.4)", stars: true },
  { id: "golden", name: "Golden Legend", price: 1200, body: "#FFC72C", edge: "#B07A00", stripe: "#FFFFFF", grip: "#7A1F3D", glow: "rgba(255,224,102,0.4)" },
  { id: "diamond", name: "Diamond Edge", price: 1800, body: "#DFF6FF", edge: "#4FA8D8", stripe: "#7FD8FF", grip: "#0B0F3A", glow: "rgba(160,230,255,0.55)", stars: true },
];

// the match ball itself: seen on every delivery
export const BALLS = [
  { id: "red", name: "Classic Red", price: 0, fill: "#E8364F", rim: "#FFFFFF", seam: "#FFE066" },
  { id: "white", name: "White Ball", price: 100, fill: "#F7F7FB", rim: "#C9CDE0", seam: "#E8364F" },
  { id: "pink", name: "Pink Ball", price: 200, fill: "#FF5FA8", rim: "#FFFFFF", seam: "#FFFFFF" },
  { id: "neon", name: "Neon Ball", price: 350, fill: "#C6FF3D", rim: "#0B0F3A", seam: "#0B0F3A", halo: "rgba(198,255,61,0.35)" },
  { id: "gold", name: "Golden Ball", price: 600, fill: "#FFC72C", rim: "#FFF4C2", seam: "#B07A00", halo: "rgba(255,224,102,0.4)" },
  { id: "fire", name: "Fire Ball", price: 900, fill: "#FF6A00", rim: "#FFE066", seam: "#E8364F", halo: "rgba(255,106,0,0.45)", flame: true },
];

export const TRAILS = [
  { id: "classic", name: "Classic", price: 0, colors: ["#FFFFFF"] },
  { id: "fire", name: "Fireball", price: 200, colors: ["#FFE066", "#FF8A00", "#E8364F"] },
  { id: "ice", name: "Ice Comet", price: 300, colors: ["#FFFFFF", "#9BE7FF", "#2BA3E8"] },
  { id: "toxic", name: "Toxic", price: 450, colors: ["#E8FF4D", "#3ED6B5", "#159A5B"] },
  { id: "lightning", name: "Lightning", price: 600, colors: ["#FFFFFF", "#FFF27A", "#9BE7FF"], spark: true },
  { id: "rainbow", name: "Rainbow", price: 800, colors: ["#E8364F", "#FFB52E", "#FFE066", "#3ED6B5", "#2BA3E8", "#7C3AED"] },
  { id: "stardust", name: "Stardust", price: 1100, colors: ["#FFFFFF", "#FFE066", "#B794FF"], spark: true },
];

// what happens when you hit a SIX (fours get a smaller version)
export const FX = [
  { id: "confetti", name: "Confetti", price: 0, blurb: "Classic confetti and camera flashes" },
  { id: "fireworks", name: "Fireworks", price: 300, blurb: "Rockets burst over the stadium" },
  { id: "coins", name: "Coin Shower", price: 500, blurb: "Gold coins rain down" },
  { id: "lightning", name: "Thunder Strike", price: 750, blurb: "Lightning hits the stands" },
  { id: "rainbow", name: "Rainbow Blast", price: 1000, blurb: "Shockwave of colour across the ground" },
];

// helmet, pads and gloves (your shirt stays in team colours)
export const KITS = [
  { id: "team", name: "Team Kit", price: 0 },
  { id: "gold", name: "Gold Helmet", price: 250, helmet: "#FFC72C", stripe: "#FFFFFF", gloves: "#FFC72C", shine: true },
  { id: "stealth", name: "Stealth Black", price: 450, helmet: "#17181F", stripe: "#3ED6B5", gloves: "#3ED6B5", pads: "#2A2D3A", padLines: "#3ED6B5" },
  { id: "chrome", name: "Chrome Pro", price: 700, helmet: "#C9D3E6", stripe: "#5B6B8C", gloves: "#E8EEF8", pads: "#F2F6FF", shine: true },
  { id: "flame", name: "Flame Kit", price: 1100, helmet: "#E8364F", stripe: "#FFB52E", gloves: "#FFB52E", pads: "#FFF1E0", padLines: "#FF6A00", flames: true },
];

export const THEMES = [
  {
    id: "night",
    name: "Floodlit Night",
    price: 0,
    sky: ["#0B0F3A", "#2A2FC9"],
    glow: "rgba(255,224,102,0.22)",
    lights: true,
    stands: ["#131741", "#1E2359"],
    grass: ["#3FAE4A", "#4EC259"],
    cushion: "#2A2FC9",
  },
  {
    id: "day",
    name: "Sunny Day",
    price: 300,
    sky: ["#3E8FE0", "#BDE6FF"],
    glow: "rgba(255,255,220,0.5)",
    sun: true,
    stands: ["#5B6488", "#77809E"],
    grass: ["#4CB850", "#5CCB5F"],
    cushion: "#E8364F",
  },
  {
    id: "sunset",
    name: "Golden Sunset",
    price: 500,
    sky: ["#2B1055", "#FF7E5F"],
    glow: "rgba(255,180,80,0.45)",
    sun: true,
    stands: ["#2A1240", "#43205E"],
    grass: ["#3F9E47", "#4DB056"],
    cushion: "#7C3AED",
  },
  {
    id: "neon",
    name: "Neon Arena",
    price: 900,
    sky: ["#05010F", "#3B0A6B"],
    glow: "rgba(62,214,181,0.3)",
    lights: true,
    neon: true,
    stands: ["#0D0420", "#1A0838"],
    grass: ["#1F7A4A", "#26905A"],
    cushion: "#05010F",
  },
  {
    id: "snow",
    name: "Snowy Night",
    price: 700,
    sky: ["#0E1A3A", "#5C7BB8"],
    glow: "rgba(200,225,255,0.3)",
    lights: true,
    snow: true,
    stands: ["#1B2648", "#2A3866"],
    grass: ["#5FAE6A", "#6FBF79"],
    cushion: "#FFFFFF",
  },
  {
    id: "desert",
    name: "Desert Dunes",
    price: 1300,
    sky: ["#F7A64A", "#FFE3A3"],
    glow: "rgba(255,240,200,0.55)",
    sun: true,
    stands: ["#B9773C", "#D2924F"],
    grass: ["#6DB54E", "#7CC45A"],
    cushion: "#7A1F3D",
  },
];

export const SHOP = { bats: BATS, balls: BALLS, trails: TRAILS, fx: FX, kits: KITS, themes: THEMES };
export const byId = (list, id) => list.find((x) => x.id === id) ?? list[0];

/** Is there anything new the player can afford? (red dot on the menu's Shop button) */
export function canBuySomething(profile) {
  return Object.entries(SHOP).some(([kind, list]) => list.some((it) => it.price > 0 && it.price <= profile.coins && !profile.owned[kind]?.includes(it.id)));
}
