import { Guild, EmbedBuilder } from "discord.js";
import { getGuildConfig } from "../database/client";
import { baseEmbed } from "../utils/embeds";
import { env } from "../config/env";
import { logger } from "../utils/logger";

export class AuditLogService {
  static async log(guild: Guild, embed: EmbedBuilder): Promise<void> {
    try {
      const config = await getGuildConfig();
      const channelId = config.teamLogChannelId || env.TEAM_LOG_CHANNEL_ID;
      if (!channelId) return; // not configured yet, silently skip

      const channel = await guild.channels.fetch(channelId).catch(() => null);
      if (!channel || !channel.isTextBased()) return;

      await channel.send({ embeds: [embed] });
    } catch (err) {
      logger.error("Failed to write audit log", { err });
    }
  }

  static teamCreated(teamName: string, leaderTag: string, color: string) {
    return baseEmbed()
      .setTitle("🆕 Team Created")
      .addFields(
        { name: "Team", value: teamName, inline: true },
        { name: "Leader", value: leaderTag, inline: true },
        { name: "Color", value: color, inline: true },
      );
  }

  static teamDeleted(teamName: string, adminTag: string) {
    return baseEmbed()
      .setTitle("🗑️ Team Deleted")
      .addFields({ name: "Team", value: teamName }, { name: "Admin", value: adminTag });
  }

  static memberJoined(teamName: string, memberTag: string) {
    return baseEmbed()
      .setTitle("➕ Member Joined")
      .addFields({ name: "Team", value: teamName, inline: true }, { name: "Member", value: memberTag, inline: true });
  }

  static memberLeft(teamName: string, memberTag: string) {
    return baseEmbed()
      .setTitle("➖ Member Left")
      .addFields({ name: "Team", value: teamName, inline: true }, { name: "Member", value: memberTag, inline: true });
  }

  static pointsUpdated(opts: {
    teamName: string;
    adminTag: string;
    action: string;
    oldPoints: number;
    newPoints: number;
    reason: string;
  }) {
    return baseEmbed()
      .setTitle("⭐ Team Point Update")
      .addFields(
        { name: "Team", value: opts.teamName, inline: true },
        { name: "Admin", value: opts.adminTag, inline: true },
        { name: "Action", value: opts.action, inline: true },
        { name: "Old", value: String(opts.oldPoints), inline: true },
        { name: "New", value: String(opts.newPoints), inline: true },
        { name: "Reason", value: opts.reason },
      );
  }

  static teamBanned(teamName: string, adminTag: string, reason: string) {
    return baseEmbed()
      .setTitle("🚫 Team Banned")
      .addFields({ name: "Team", value: teamName, inline: true }, { name: "Admin", value: adminTag, inline: true }, { name: "Reason", value: reason });
  }

  static teamUnbanned(teamName: string, adminTag: string) {
    return baseEmbed()
      .setTitle("✅ Team Unbanned")
      .addFields({ name: "Team", value: teamName, inline: true }, { name: "Admin", value: adminTag, inline: true });
  }

  static leadershipTransferred(teamName: string, oldLeaderTag: string, newLeaderTag: string) {
    return baseEmbed()
      .setTitle("👑 Leadership Transferred")
      .addFields(
        { name: "Team", value: teamName, inline: true },
        { name: "From", value: oldLeaderTag, inline: true },
        { name: "To", value: newLeaderTag, inline: true },
      );
  }

  static permissionDecision(userTag: string, approved: boolean, adminTag: string) {
    return baseEmbed()
      .setTitle(approved ? "✅ Team Creation Permission Granted" : "❌ Team Creation Request Rejected")
      .addFields({ name: "User", value: userTag, inline: true }, { name: "Admin", value: adminTag, inline: true });
  }
}
