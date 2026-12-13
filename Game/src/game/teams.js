// Teams: made-up clubs plus national sides (shown with colour badges, no flags or logos).
export const CLUBS = [
  { id: "tigers", name: "Blue Tigers", short: "BLT", primary: "#2A2FC9", secondary: "#FFB52E", mascot: "🐯" },
  { id: "falcons", name: "Emerald Falcons", short: "EMF", primary: "#159A5B", secondary: "#FFE066", mascot: "🦅" },
  { id: "lions", name: "Golden Lions", short: "GLN", primary: "#E9A400", secondary: "#0B0F3A", mascot: "🦁" },
  { id: "kings", name: "Crimson Kings", short: "CRK", primary: "#C8243D", secondary: "#FFE066", mascot: "👑" },
  { id: "strikers", name: "Sky Strikers", short: "SKS", primary: "#2BA3E8", secondary: "#FFFFFF", mascot: "⚡" },
  { id: "panthers", name: "Royal Panthers", short: "RYP", primary: "#7C3AED", secondary: "#3ED6B5", mascot: "🐆" },
  { id: "hawks", name: "Orange Hawks", short: "ORH", primary: "#F26B1D", secondary: "#0B0F3A", mascot: "🪶" },
  { id: "wolves", name: "Shadow Wolves", short: "SHW", primary: "#2E3248", secondary: "#E8364F", mascot: "🐺" },
];

export const COUNTRIES = [
  { id: "ind", name: "India", short: "IND", primary: "#1E5BD8", secondary: "#FF9933" },
  { id: "aus", name: "Australia", short: "AUS", primary: "#F2C200", secondary: "#0B6B3A" },
  { id: "eng", name: "England", short: "ENG", primary: "#1C2C5B", secondary: "#E8364F" },
  { id: "pak", name: "Pakistan", short: "PAK", primary: "#0B7A3B", secondary: "#FFFFFF" },
  { id: "nz", name: "New Zealand", short: "NZ", primary: "#151515", secondary: "#FFFFFF" },
  { id: "sa", name: "South Africa", short: "SA", primary: "#0B6B3A", secondary: "#FFC72C" },
  { id: "sl", name: "Sri Lanka", short: "SL", primary: "#1A3E8C", secondary: "#FFC72C" },
  { id: "wi", name: "West Indies", short: "WI", primary: "#7A1F3D", secondary: "#FFC72C" },
  { id: "ban", name: "Bangladesh", short: "BAN", primary: "#006A4E", secondary: "#E8364F" },
  { id: "afg", name: "Afghanistan", short: "AFG", primary: "#1F4FA8", secondary: "#E8364F" },
].map((t) => ({ ...t, country: true }));

export const ALL_TEAMS = [...CLUBS, ...COUNTRIES];

export const teamById = (id) => ALL_TEAMS.find((t) => t.id === id) ?? CLUBS[0];

/** What goes in the round badge: mascot for clubs, short code for countries. */
export const badgeOf = (t) => t.mascot ?? t.short;

export const DUEL_COLORS = [
  { primary: "#2A2FC9", secondary: "#FFB52E" },
  { primary: "#F26B1D", secondary: "#0B0F3A" },
];
