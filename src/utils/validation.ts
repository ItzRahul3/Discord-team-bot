const HEX_COLOR_REGEX = /^#([0-9A-Fa-f]{6})$/;
const MC_USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/; // official Mojang username rules
const DISCORD_ID_REGEX = /^[0-9]{15,25}$/;

export function isValidHexColor(color: string): boolean {
  return HEX_COLOR_REGEX.test(color.trim());
}

/** Common color names -> hex, so admins can type `red`/`sky blue` instead of memorizing hex codes. */
const NAMED_COLORS: Record<string, string> = {
  red: "#E74C3C",
  darkred: "#992D22",
  orange: "#E67E22",
  yellow: "#F1C40F",
  gold: "#F1C40F",
  green: "#2ECC71",
  darkgreen: "#1F8B4C",
  lime: "#32CD32",
  teal: "#1ABC9C",
  cyan: "#00FFFF",
  aqua: "#00FFFF",
  skyblue: "#00BFFF",
  blue: "#3498DB",
  darkblue: "#206694",
  navy: "#34495E",
  purple: "#9B59B6",
  darkpurple: "#71368A",
  magenta: "#E91E63",
  pink: "#FF69B4",
  hotpink: "#FF69B4",
  fuchsia: "#EB459E",
  brown: "#8B4513",
  black: "#000000",
  white: "#FFFFFF",
  gray: "#95A5A6",
  grey: "#95A5A6",
  darkgray: "#607D8B",
  darkgrey: "#607D8B",
  silver: "#BDC3C7",
  indigo: "#4B0082",
  violet: "#8F00FF",
  turquoise: "#40E0D0",
  coral: "#FF7F50",
  salmon: "#FA8072",
  crimson: "#DC143C",
  maroon: "#800000",
  olive: "#808000",
  blurple: "#5865F2",
  greyple: "#99AAB5",
};

/**
 * Resolves a user-typed color into a normalized "#RRGGBB" hex string.
 * Accepts hex (with or without leading `#`) or a common color name
 * (case-insensitive, spaces/dashes/underscores ignored, e.g. "sky blue").
 * Returns null if the input matches neither.
 */
export function resolveColor(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed.length === 0) return null;

  const hexCandidate = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (isValidHexColor(hexCandidate)) return hexCandidate.toUpperCase();

  const key = trimmed.toLowerCase().replace(/[\s_-]/g, "");
  return NAMED_COLORS[key] ?? null;
}

const RANDOM_COLOR_POOL = Object.values(NAMED_COLORS);

/** Picks a random hex from the named-color palette — used as a sensible default when no color is specified. */
export function pickRandomColor(): string {
  return RANDOM_COLOR_POOL[Math.floor(Math.random() * RANDOM_COLOR_POOL.length)];
}

export function isValidMinecraftUsername(name: string): boolean {
  return MC_USERNAME_REGEX.test(name.trim());
}

export function isValidDiscordId(id: string): boolean {
  return DISCORD_ID_REGEX.test(id.trim());
}

export function isValidTeamName(name: string): { ok: boolean; reason?: string } {
  const trimmed = name.trim();
  if (trimmed.length === 0) return { ok: false, reason: "Team name cannot be empty." };
  if (trimmed.length > 32) return { ok: false, reason: "Team name must be 32 characters or fewer." };
  // Discord role/channel-safe: letters, numbers, spaces, dashes, underscores
  if (!/^[\w\s\-]+$/u.test(trimmed)) {
    return { ok: false, reason: "Team name may only contain letters, numbers, spaces, `-` and `_`." };
  }
  return { ok: true };
}

/** Discord channel names: lowercase, spaces -> dashes, strip invalid chars. */
export function toChannelSafeName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9\-_]/g, "")
    .slice(0, 90);
}
