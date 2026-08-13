import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { TeamService } from "../../services/TeamService";
import { AuditLogService } from "../../services/AuditLogService";
import { LeaderboardService } from "../../services/LeaderboardService";
import { logger } from "../../utils/logger";

export async function handleBan(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can ban teams.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const reason = interaction.options.getString("reason", true);

  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }
  if (team.status === "BANNED") {
    await interaction.reply({ embeds: [errorEmbed("Already Banned", `**${team.name}** is already banned.`)], ephemeral: true });
    return;
  }

  await interaction.deferReply();
  await TeamService.banTeam(interaction.guild!, team.id, interaction.user.id, reason);

  await interaction.editReply({
    embeds: [
      successEmbed(
        "Team Banned",
        `**${team.name}** has been banned.\nReason: ${reason}\n\nTheir channels are now locked and they've been removed from the leaderboard until unbanned.`,
      ),
    ],
  });

  await AuditLogService.log(interaction.guild!, AuditLogService.teamBanned(team.name, `<@${interaction.user.id}>`, reason));

  // Banned teams drop off the leaderboard immediately.
  LeaderboardService.refresh(interaction.guild!).catch((err) => logger.error("Leaderboard refresh failed after team ban", { err }));
}

export async function handleUnban(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can unban teams.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }
  if (team.status !== "BANNED") {
    await interaction.reply({ embeds: [errorEmbed("Not Banned", `**${team.name}** isn't currently banned.`)], ephemeral: true });
    return;
  }

  await interaction.deferReply();
  await TeamService.unbanTeam(interaction.guild!, team.id);

  await interaction.editReply({
    embeds: [successEmbed("Team Unbanned", `**${team.name}** has been unbanned — their channel access and leaderboard spot are restored.`)],
  });

  await AuditLogService.log(interaction.guild!, AuditLogService.teamUnbanned(team.name, `<@${interaction.user.id}>`));

  LeaderboardService.refresh(interaction.guild!).catch((err) => logger.error("Leaderboard refresh failed after team unban", { err }));
}
