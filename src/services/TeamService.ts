import {
  ChannelType,
  Guild,
  PermissionFlagsBits,
  OverwriteResolvable,
  Role,
} from "discord.js";
import { prisma, getGuildConfig } from "../database/client";
import { env } from "../config/env";
import { toChannelSafeName } from "../utils/validation";
import { logger } from "../utils/logger";

export class TeamService {
  /** Builds the permission overwrite list: @everyone denied, team role + admin allowed. */
  private static async buildOverwrites(guild: Guild, teamRoleId: string): Promise<OverwriteResolvable[]> {
    const config = await getGuildConfig();
    const adminRoleId = config.adminRoleId || env.ADMIN_ROLE_ID;

    const overwrites: OverwriteResolvable[] = [
      {
        id: guild.roles.everyone.id,
        deny: [PermissionFlagsBits.ViewChannel],
      },
      {
        id: teamRoleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.Connect,
          PermissionFlagsBits.Speak,
        ],
      },
      {
        id: guild.client.user!.id, // bot itself always needs access
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles],
      },
    ];

    if (adminRoleId) {
      overwrites.push({
        id: adminRoleId,
        allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages],
      });
    }

    return overwrites;
  }

  /**
   * Moves a team role to sit directly under the bot's own highest role — i.e. the
   * top of the hierarchy, just below the bot. Discord won't let a bot set a role's
   * position at or above its own highest role, so we clamp to (botHighest - 1).
   * Silently skipped (with a warning log) if the bot lacks Manage Roles or the
   * reposition otherwise fails — team creation should never hard-fail over this.
   */
  private static async positionRoleBelowBot(guild: Guild, role: Role): Promise<void> {
    try {
      const botMember = await guild.members.fetchMe();
      const botHighest = botMember.roles.highest.position;
      const targetPosition = Math.max(1, botHighest - 1);
      if (role.position !== targetPosition) {
        await role.setPosition(targetPosition);
      }
    } catch (err) {
      logger.warn("Could not move team role under the bot's role — check bot role hierarchy/permissions", { err, roleId: role.id });
    }
  }

  /**
   * Full team creation: Discord role + category + text/voice channels, then DB record.
   * If DB write fails after Discord resources are made, we roll back the Discord side
   * so we never end up with orphaned channels/roles.
   */
  static async createTeam(opts: {
    guild: Guild;
    teamName: string;
    color: string;
    leaderDiscordId: string;
    leaderMcUsername: string;
    createdBy: string;
  }) {
    const { guild, teamName, color, leaderDiscordId, leaderMcUsername, createdBy } = opts;
    const safeName = toChannelSafeName(teamName);

    const role = await guild.roles.create({
      name: teamName,
      color: color as `#${string}`,
      mentionable: true,
      hoist: true,
      reason: `Team created by ${createdBy}`,
    });
    await this.positionRoleBelowBot(guild, role);

    let category, textChannel, voiceChannel;
    try {
      const overwrites = await this.buildOverwrites(guild, role.id);

      category = await guild.channels.create({
        name: teamName,
        type: ChannelType.GuildCategory,
        permissionOverwrites: overwrites,
      });

      textChannel = await guild.channels.create({
        name: `${safeName}-chat`,
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: overwrites,
      });

      voiceChannel = await guild.channels.create({
        name: `${safeName}-voice`,
        type: ChannelType.GuildVoice,
        parent: category.id,
        permissionOverwrites: overwrites,
      });

      const leaderMember = await guild.members.fetch(leaderDiscordId);
      await leaderMember.roles.add(role);

      const team = await prisma.team.create({
        data: {
          name: teamName,
          nameLower: teamName.toLowerCase(),
          color,
          leaderDiscordId,
          leaderMcUsername,
          roleId: role.id,
          categoryId: category.id,
          textChannelId: textChannel.id,
          voiceChannelId: voiceChannel.id,
          createdBy,
          members: {
            create: {
              discordId: leaderDiscordId,
              mcUsername: leaderMcUsername,
              role: "LEADER",
            },
          },
        },
        include: { members: true },
      });

      return team;
    } catch (err) {
      logger.error("Team creation failed mid-way, rolling back Discord resources", { err });
      await role.delete().catch(() => null);
      await textChannel?.delete().catch(() => null);
      await voiceChannel?.delete().catch(() => null);
      await category?.delete().catch(() => null);
      throw err;
    }
  }

  static async deleteTeam(guild: Guild, teamId: string) {
    const team = await prisma.team.findUnique({ where: { id: teamId } });
    if (!team) throw new Error("Team not found");

    await guild.roles.fetch(team.roleId).then((r) => r?.delete().catch(() => null));
    for (const channelId of [team.textChannelId, team.voiceChannelId, team.categoryId]) {
      const ch = await guild.channels.fetch(channelId).catch(() => null);
      if (ch) await ch.delete().catch(() => null);
    }

    await prisma.team.delete({ where: { id: teamId } });
    return team;
  }

  /** Recreates any missing Discord resources (role/category/channels) for a team and syncs DB. */
  static async repairTeam(guild: Guild, teamId: string) {
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    const updates: Record<string, string> = {};

    let role = await guild.roles.fetch(team.roleId).catch(() => null);
    if (!role) {
      role = await guild.roles.create({ name: team.name, color: team.color as `#${string}`, mentionable: true, hoist: true });
      await this.positionRoleBelowBot(guild, role);
      updates.roleId = role.id;
    }

    const overwrites = await this.buildOverwrites(guild, role.id);

    let category = await guild.channels.fetch(team.categoryId).catch(() => null);
    if (!category) {
      category = await guild.channels.create({
        name: team.name,
        type: ChannelType.GuildCategory,
        permissionOverwrites: overwrites,
      });
      updates.categoryId = category.id;
    }

    const safeName = toChannelSafeName(team.name);

    let textChannel = await guild.channels.fetch(team.textChannelId).catch(() => null);
    if (!textChannel) {
      textChannel = await guild.channels.create({
        name: `${safeName}-chat`,
        type: ChannelType.GuildText,
        parent: category.id,
        permissionOverwrites: overwrites,
      });
      updates.textChannelId = textChannel.id;
    }

    let voiceChannel = await guild.channels.fetch(team.voiceChannelId).catch(() => null);
    if (!voiceChannel) {
      voiceChannel = await guild.channels.create({
        name: `${safeName}-voice`,
        type: ChannelType.GuildVoice,
        parent: category.id,
        permissionOverwrites: overwrites,
      });
      updates.voiceChannelId = voiceChannel.id;
    }

    if (Object.keys(updates).length > 0) {
      await prisma.team.update({ where: { id: teamId }, data: updates });
    }

    return updates;
  }

  static async renameTeam(guild: Guild, teamId: string, newName: string) {
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    const safeName = toChannelSafeName(newName);

    await Promise.all([
      (async () => {
        const r = await guild.roles.fetch(team.roleId);
        await r?.setName(newName);
      })(),
      (async () => {
        const c = await guild.channels.fetch(team.categoryId);
        await c?.setName(newName);
      })(),
      (async () => {
        const c = await guild.channels.fetch(team.textChannelId);
        if (c && "setName" in c) await c.setName(`${safeName}-chat`);
      })(),
      (async () => {
        const c = await guild.channels.fetch(team.voiceChannelId);
        if (c && "setName" in c) await c.setName(`${safeName}-voice`);
      })(),
    ]);

    return prisma.team.update({
      where: { id: teamId },
      data: { name: newName, nameLower: newName.toLowerCase() },
    });
  }

  static async changeColor(guild: Guild, teamId: string, color: string) {
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    const role = await guild.roles.fetch(team.roleId);
    await role?.setColor(color as `#${string}`);
    return prisma.team.update({ where: { id: teamId }, data: { color } });
  }

  /** Locks/unlocks a team's channels for its own role: no chat, no voice — used by ban/unban. */
  private static async setChannelRestriction(
    guild: Guild,
    team: { roleId: string; categoryId: string; textChannelId: string; voiceChannelId: string },
    restricted: boolean,
  ): Promise<void> {
    const channelIds = [team.categoryId, team.textChannelId, team.voiceChannelId];
    for (const channelId of channelIds) {
      const channel = await guild.channels.fetch(channelId).catch(() => null);
      if (!channel || !("permissionOverwrites" in channel)) continue;
      await channel.permissionOverwrites
        .edit(team.roleId, {
          SendMessages: !restricted,
          AddReactions: !restricted,
          Connect: !restricted,
          Speak: !restricted,
        })
        .catch((err: unknown) => logger.error("Failed to update channel restriction", { err, channelId, restricted }));
    }
  }

  /** Bans a team: locks their text/voice channels (view-only) and pulls them off the leaderboard. */
  static async banTeam(guild: Guild, teamId: string, adminId: string, reason: string) {
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    await this.setChannelRestriction(guild, team, true);
    return prisma.team.update({
      where: { id: teamId },
      data: { status: "BANNED", bannedReason: reason, bannedBy: adminId, bannedAt: new Date() },
    });
  }

  /** Reverses a ban: restores channel access and returns the team to the active leaderboard. */
  static async unbanTeam(guild: Guild, teamId: string) {
    const team = await prisma.team.findUniqueOrThrow({ where: { id: teamId } });
    await this.setChannelRestriction(guild, team, false);
    return prisma.team.update({
      where: { id: teamId },
      data: { status: "ACTIVE", bannedReason: null, bannedBy: null, bannedAt: null },
    });
  }
}
