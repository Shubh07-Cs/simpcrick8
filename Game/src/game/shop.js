// Things players can unlock with coins. The first item of each list is free.
export const BATS = [
  { id: "classic", name: "Classic Willow", price: 0, body: "#FFE066", edge: "#805600", stripe: "#FFB52E", grip: "#0B0F3A" },
  { id: "crimson", name: "Crimson Blade", price: 150, body: "#E8364F", edge: "#7A1020", stripe: "#FFE066", grip: "#0B0F3A" },
  { id: "ocean", name: "Ocean Breeze", price: 250, body: "#2BA3E8", edge: "#0B4F80", stripe: "#FFFFFF", grip: "#0B0F3A" },
  { id: "neon", name: "Neon Smash", price: 400, body: "#3ED6B5", edge: "#0B6B55", stripe: "#E8FF4D", grip: "#7C3AED" },
  { id: "carbon", name: "Carbon Pro", price: 600, body: "#2E3248", edge: "#0B0F3A", stripe: "#E8364F", grip: "#E8364F" },
  { id: "golden", name: "Golden Legend", price: 1200, body: "#FFC72C", edge: "#B07A00", stripe: "#FFFFFF", grip: "#7A1F3D", glow: true },
];

export const TRAILS = [
  { id: "classic", name: "Classic", price: 0, colors: ["#FFFFFF"] },
  { id: "fire", name: "Fireball", price: 200, colors: ["#FFE066", "#FF8A00", "#E8364F"] },
  { id: "ice", name: "Ice Comet", price: 300, colors: ["#FFFFFF", "#9BE7FF", "#2BA3E8"] },
  { id: "toxic", name: "Toxic", price: 450, colors: ["#E8FF4D", "#3ED6B5", "#159A5B"] },
  { id: "rainbow", name: "Rainbow", price: 800, colors: ["#E8364F", "#FFB52E", "#FFE066", "#3ED6B5", "#2BA3E8", "#7C3AED"] },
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
];

export const SHOP = { bats: BATS, trails: TRAILS, themes: THEMES };
export const byId = (list, id) => list.find((x) => x.id === id) ?? list[0];
