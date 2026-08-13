import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { resolveColor, isValidMinecraftUsername, isValidTeamName } from "../../utils/validation";
import { TeamService } from "../../services/TeamService";
import { AuditLogService } from "../../services/AuditLogService";
import { LeaderboardService } from "../../services/LeaderboardService";
import { logger } from "../../utils/logger";

export async function handleCreate(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild!;
  const userId = interaction.user.id;

  const name = interaction.options.getString("name", true).trim();
  const colorInput = interaction.options.getString("color", true).trim();
  const mcUsername = interaction.options.getString("minecraft_username", true).trim();

  // --- Validation ---
  const nameCheck = isValidTeamName(name);
  if (!nameCheck.ok) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Team Name", nameCheck.reason)] });
    return;
  }
  const color = resolveColor(colorInput);
  if (!color) {
    await interaction.editReply({
      embeds: [errorEmbed("Invalid Color", "Use a HEX color like `#FF0000`, or a common color name like `red`, `blue`, `teal`.")],
    });
    return;
  }
  if (!isValidMinecraftUsername(mcUsername)) {
    await interaction.editReply({
      embeds: [errorEmbed("Invalid Minecraft Username", "Must be 3-16 characters: letters, numbers, underscores only.")],
    });
    return;
  }

  // --- Permission check: must have an unused, non-expired grant ---
  const permission = await prisma.teamCreatePermission.findUnique({ where: { discordId: userId } });
  const now = new Date();
  const hasValidPermission =
    permission && !permission.used && (!permission.expiresAt || permission.expiresAt > now);

  if (!hasValidPermission) {
    await interaction.editReply({
      embeds: [
        errorEmbed(
          "Permission Required",
          "You haven't been granted team creation permission. Open a ticket first with `/ticket create`.",
        ),
      ],
    });
    return;
  }

  // --- Restriction: 1 team per user (as leader), 1 team membership per user ---
  const [existingLeaderTeam, existingMembership] = await Promise.all([
    prisma.team.findUnique({ where: { leaderDiscordId: userId } }),
    prisma.teamMember.findUnique({ where: { discordId: userId } }),
  ]);
  if (existingLeaderTeam) {
    await interaction.editReply({ embeds: [errorEmbed("Already a Leader", "You already lead a team. One team per user.")] });
    return;
  }
  if (existingMembership) {
    await interaction.editReply({ embeds: [errorEmbed("Already in a Team", "You're already a member of another team.")] });
    return;
  }

  const duplicate = await prisma.team.findUnique({ where: { nameLower: name.toLowerCase() } });
  if (duplicate) {
    await interaction.editReply({ embeds: [errorEmbed("Team Already Exists", `A team named **${name}** already exists.`)] });
    return;
  }

  // --- Create everything ---
  try {
    const team = await TeamService.createTeam({
      guild,
      teamName: name,
      color,
      leaderDiscordId: userId,
      leaderMcUsername: mcUsername,
      createdBy: userId,
    });

    await prisma.teamCreatePermission.update({ where: { discordId: userId }, data: { used: true } });

    await interaction.editReply({
      embeds: [
        successEmbed(
          "Team Created!",
          `**${team.name}** is ready.\n\n<#${team.textChannelId}> • <#${team.voiceChannelId}> • <@&${team.roleId}>`,
        ),
      ],
    });

    await AuditLogService.log(guild, AuditLogService.teamCreated(team.name, `<@${userId}>`, color));

    // New team joins the standings at 0 points — keep the auto leaderboard in sync.
    LeaderboardService.refresh(guild).catch((err) => logger.error("Leaderboard refresh failed after team creation", { err }));
  } catch (err) {
    logger.error("Team creation failed", { err });
    await interaction.editReply({
      embeds: [errorEmbed("Creation Failed", "Something went wrong creating your team's Discord resources. Try again or contact an admin.")],
    });
  }
}
