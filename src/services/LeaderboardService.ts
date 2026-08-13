import { Guild } from "discord.js";
import { prisma, getGuildConfig } from "../database/client";
import { PointService } from "./PointService";
import { baseEmbed } from "../utils/embeds";
import { BRAND } from "../config/env";
import { computeRanks, ordinal, rankEmoji } from "../utils/ranking";
import { logger } from "../utils/logger";

const TOP_N = 10;

export class LeaderboardService {
  // Coalesces bursts of rapid point/team changes into a single in-flight refresh per guild,
  // so N point updates fired close together only ever result in one Discord API edit running
  // at a time (plus, at most, one more to pick up whatever changed while it was running).
  private static inFlight = new Set<string>();
  private static rerunQueued = new Set<string>();

  /**
   * Admin config entry point: point the leaderboard at a channel and post/refresh
   * the message immediately. Resets the stored message ID so a fresh message is
   * created in the new channel.
   */
  static async setupChannel(guild: Guild, channelId: string): Promise<void> {
    await prisma.guildConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", leaderboardChannelId: channelId, leaderboardMessageId: null },
      update: { leaderboardChannelId: channelId, leaderboardMessageId: null },
    });
    await this.refresh(guild);
  }

  /** Turns the auto leaderboard off. The old message (if any) is left as-is, just no longer maintained. */
  static async disable(): Promise<void> {
    await prisma.guildConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", leaderboardChannelId: null, leaderboardMessageId: null },
      update: { leaderboardChannelId: null, leaderboardMessageId: null },
    });
  }

  /**
   * Refreshes the leaderboard message for a guild. Safe to call as often as needed
   * (e.g. after every points/team change) — concurrent calls for the same guild are
   * coalesced into a single in-flight update instead of firing duplicate API calls.
   * No-ops silently if no leaderboard channel is configured.
   */
  static async refresh(guild: Guild): Promise<void> {
    if (this.inFlight.has(guild.id)) {
      // A refresh is already running for this guild — just make sure it runs
      // one more time after it finishes, so this change isn't lost.
      this.rerunQueued.add(guild.id);
      return;
    }

    this.inFlight.add(guild.id);
    try {
      await this.doRefresh(guild);
    } catch (err) {
      logger.error("Leaderboard refresh failed", { err, guildId: guild.id });
    } finally {
      this.inFlight.delete(guild.id);
      if (this.rerunQueued.has(guild.id)) {
        this.rerunQueued.delete(guild.id);
        void this.refresh(guild);
      }
    }
  }

  private static async doRefresh(guild: Guild): Promise<void> {
    const config = await getGuildConfig();
    if (!config.leaderboardChannelId) return; // not configured — do nothing

    const teams = await PointService.getLeaderboard();
    const embed = this.buildEmbed(teams);

    let channel;
    try {
      channel = await guild.channels.fetch(config.leaderboardChannelId);
    } catch (err) {
      logger.warn("Leaderboard channel could not be fetched (deleted or inaccessible?)", {
        err,
        channelId: config.leaderboardChannelId,
      });
      return;
    }

    if (!channel || !channel.isTextBased()) {
      logger.warn("Configured leaderboard channel is missing or not text-based", {
        channelId: config.leaderboardChannelId,
      });
      return;
    }

    // Try to edit the existing message in place first — this is the common path.
    if (config.leaderboardMessageId) {
      try {
        const existing = await channel.messages.fetch(config.leaderboardMessageId);
        await existing.edit({ embeds: [embed] });
        return;
      } catch (err) {
        // Message was deleted manually (or otherwise unfetchable) — fall through and recreate it.
        logger.warn("Leaderboard message missing/unfetchable, recreating", {
          err,
          messageId: config.leaderboardMessageId,
        });
      }
    }

    // No message yet, or the previous one is gone — post a fresh one and remember its ID.
    try {
      const sent = await channel.send({ embeds: [embed] });
      await prisma.guildConfig.update({ where: { id: "singleton" }, data: { leaderboardMessageId: sent.id } });
    } catch (err) {
      logger.error("Failed to post leaderboard message (missing permissions?)", { err, channelId: channel.id });
    }
  }

  /** Builds the leaderboard embed. Exported logic so /team leaderboard can reuse identical ranking. */
  static buildEmbed(teams: Awaited<ReturnType<typeof PointService.getLeaderboard>>) {
    const embed = baseEmbed().setColor(0xf5c518).setTitle("🏆 Minecraft Event — Team Leaderboard");

    if (teams.length === 0) {
      embed.setDescription("No teams yet — the leaderboard will populate once teams are created.");
      return embed;
    }

    const top = teams.slice(0, TOP_N);
    const ranks = computeRanks(teams).slice(0, TOP_N);

    const lines = top.map((team, i) => {
      const rank = ranks[i];
      const pointsLabel = team.points === 1 ? "Point" : "Points";
      // Team name always shows here regardless of points (0 included) — only a
      // missing team for a slot (see the padding below) gets the "--" placeholder.
      return `${rankEmoji(rank)}  **${ordinal(rank)}** — **${team.name}** — ${team.points} ${pointsLabel}`;
    });

    // Always render exactly TOP_N slots. If fewer than TOP_N teams exist,
    // pad the remaining ranks with a "--" placeholder line instead of just
    // omitting them, so the leaderboard always shows a full 1st-10th list.
    for (let rank = top.length + 1; rank <= TOP_N; rank++) {
      lines.push(`${rankEmoji(rank)}  **${ordinal(rank)}** — --`);
    }

    embed.setDescription(lines.join("\n\n"));
    embed.setFooter({ text: `${teams.length} team${teams.length === 1 ? "" : "s"} competing • ${BRAND.FOOTER}` });
    embed.setTimestamp();
    return embed;
  }
}
