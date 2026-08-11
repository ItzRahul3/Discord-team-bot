import "dotenv/config";

function required(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required env var: ${name}. Check your .env file (see .env.example).`);
  }
  return val;
}

export const env = {
  DISCORD_TOKEN: required("DISCORD_TOKEN"),
  CLIENT_ID: required("CLIENT_ID"),
  GUILD_ID: required("GUILD_ID"),
  DATABASE_URL: process.env.DATABASE_URL ?? "file:./dev.db",

  ADMIN_ROLE_ID: process.env.ADMIN_ROLE_ID ?? "",
  SUPER_ADMIN_ROLE_ID: process.env.SUPER_ADMIN_ROLE_ID ?? "",
  TEAM_LOG_CHANNEL_ID: process.env.TEAM_LOG_CHANNEL_ID ?? "",
  TICKET_CATEGORY_ID: process.env.TICKET_CATEGORY_ID ?? "",

  MAX_TEAM_MEMBERS: Number(process.env.MAX_TEAM_MEMBERS ?? 20),
  INVITE_EXPIRY_HOURS: Number(process.env.INVITE_EXPIRY_HOURS ?? 24),
};

export const BRAND = {
  NAME: "Yakuza Teams",
  COLOR: 0x00b7ff,
  FOOTER: "Yakuza Teams • by rahul_3553",
};
