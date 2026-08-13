import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { resolveColor, isValidMinecraftUsername, isValidTeamName } from "../../utils/validation";
import { TeamService } from "../../services/TeamService";
import { AuditLogService } from "../../services/AuditLogService";
import { LeaderboardService } from "../../services/LeaderboardService";
import { isAdmin } from "../../permissions/checks";
import { logger } from "../../utils/logger";

export async function handleCreate(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild!;
  const callerId = interaction.user.id;

  const leaderOption = interaction.options.getUser("leader", false);
  const name = interaction.options.getString("name", true).trim();
  const colorInput = interaction.options.getString("color", true).trim();
  const mcUsername = interaction.options.getString("minecraft_username", true).trim();

  // --- Admin path: `leader` supplied means "create this team on someone else's behalf." ---
  let leaderId = callerId;
  let isAdminCreate = false;
  if (leaderOption) {
    const callerMember = await guild.members.fetch(callerId);
    if (!(await isAdmin(callerMember))) {
      await interaction.editReply({ embeds: [errorEmbed("No Permission", "Only admins can create a team on behalf of another user.")] });
      return;
    }
    if (leaderOption.bot) {
      await interaction.editReply({ embeds: [errorEmbed("Invalid Leader", "A bot can't lead a team.")] });
      return;
    }
    leaderId = leaderOption.id;
    isAdminCreate = true;
  }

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

  // --- Permission check: skipped for admin-create, since the admin's approval IS the permission. ---
  if (!isAdminCreate) {
    const permission = await prisma.teamCreatePermission.findUnique({ where: { discordId: leaderId } });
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
  }

  // --- Restriction: 1 team per user (as leader), 1 team membership per user ---
  const [existingLeaderTeam, existingMembership] = await Promise.all([
    prisma.team.findUnique({ where: { leaderDiscordId: leaderId } }),
    prisma.teamMember.findUnique({ where: { discordId: leaderId } }),
  ]);
  if (existingLeaderTeam) {
    await interaction.editReply({
      embeds: [errorEmbed("Already a Leader", isAdminCreate ? `<@${leaderId}> already leads a team. One team per user.` : "You already lead a team. One team per user.")],
    });
    return;
  }
  if (existingMembership) {
    await interaction.editReply({
      embeds: [errorEmbed("Already in a Team", isAdminCreate ? `<@${leaderId}> is already a member of another team.` : "You're already a member of another team.")],
    });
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
      leaderDiscordId: leaderId,
      leaderMcUsername: mcUsername,
      createdBy: callerId,
    });

    if (!isAdminCreate) {
      await prisma.teamCreatePermission.update({ where: { discordId: leaderId }, data: { used: true } });
    }

    await interaction.editReply({
      embeds: [
        successEmbed(
          "Team Created!",
          `**${team.name}** is ready${isAdminCreate ? ` for <@${leaderId}>` : ""}.\n\n<#${team.textChannelId}> • <#${team.voiceChannelId}> • <@&${team.roleId}>`,
        ),
      ],
    });

    await AuditLogService.log(guild, AuditLogService.teamCreated(team.name, `<@${leaderId}>`, color));

    // New team joins the standings at 0 points — keep the auto leaderboard in sync.
    LeaderboardService.refresh(guild).catch((err) => logger.error("Leaderboard refresh failed after team creation", { err }));
  } catch (err) {
    logger.error("Team creation failed", { err });
    await interaction.editReply({
      embeds: [errorEmbed("Creation Failed", "Something went wrong creating the team's Discord resources. Try again or contact an admin.")],
    });
  }
}
