const HEX_COLOR_REGEX = /^#([0-9A-Fa-f]{6})$/;
const MC_USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/; // official Mojang username rules
const DISCORD_ID_REGEX = /^[0-9]{15,25}$/;

export function isValidHexColor(color: string): boolean {
  return HEX_COLOR_REGEX.test(color.trim());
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
