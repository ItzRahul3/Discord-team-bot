import { GuildMember } from "discord.js";
import { getGuildConfig } from "../database/client";
import { env } from "../config/env";

/**
 * Admin = server Administrator permission OR configured ADMIN_ROLE_ID/SUPER_ADMIN_ROLE_ID.
 * Config in DB (set via /setup) takes priority over .env fallback.
 */
export async function isAdmin(member: GuildMember): Promise<boolean> {
  if (member.permissions.has("Administrator")) return true;

  const config = await getGuildConfig();
  const adminRoleId = config.adminRoleId || env.ADMIN_ROLE_ID;
  const superAdminRoleId = config.superAdminRoleId || env.SUPER_ADMIN_ROLE_ID;

  if (adminRoleId && member.roles.cache.has(adminRoleId)) return true;
  if (superAdminRoleId && member.roles.cache.has(superAdminRoleId)) return true;

  return false;
}

export async function isSuperAdmin(member: GuildMember): Promise<boolean> {
  if (member.permissions.has("Administrator")) return true;

  const config = await getGuildConfig();
  const superAdminRoleId = config.superAdminRoleId || env.SUPER_ADMIN_ROLE_ID;
  if (superAdminRoleId && member.roles.cache.has(superAdminRoleId)) return true;

  return false;
}
