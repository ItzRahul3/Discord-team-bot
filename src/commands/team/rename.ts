import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { isValidTeamName } from "../../utils/validation";
import { TeamService } from "../../services/TeamService";
import { LeaderboardService } from "../../services/LeaderboardService";
import { logger } from "../../utils/logger";

export async function handleRename(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can rename teams.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const newName = interaction.options.getString("new_name", true).trim();

  const nameCheck = isValidTeamName(newName);
  if (!nameCheck.ok) {
    await interaction.reply({ embeds: [errorEmbed("Invalid Name", nameCheck.reason)], ephemeral: true });
    return;
  }

  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }

  const duplicate = await prisma.team.findUnique({ where: { nameLower: newName.toLowerCase() } });
  if (duplicate && duplicate.id !== team.id) {
    await interaction.reply({ embeds: [errorEmbed("Name Taken", `A team named **${newName}** already exists.`)], ephemeral: true });
    return;
  }

  await interaction.deferReply();
  await TeamService.renameTeam(interaction.guild!, team.id, newName);
  await interaction.editReply({ embeds: [successEmbed("Team Renamed", `**${team.name}** is now **${newName}**.`)] });

  LeaderboardService.refresh(interaction.guild!).catch((err) => logger.error("Leaderboard refresh failed after team rename", { err }));
}
