import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed, baseEmbed } from "../../utils/embeds";
import { isValidMinecraftUsername } from "../../utils/validation";
import { isAdmin } from "../../permissions/checks";
import { AuditLogService } from "../../services/AuditLogService";
import { logger } from "../../utils/logger";

export async function handleAddMember(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const guild = interaction.guild!;

  const callerMember = await guild.members.fetch(interaction.user.id);
  if (!(await isAdmin(callerMember))) {
    await interaction.editReply({ embeds: [errorEmbed("No Permission", "Only admins can directly add a member to a team.")] });
    return;
  }

  const teamName = interaction.options.getString("team", true).trim();
  const targetUser = interaction.options.getUser("member", true);
  const mcUsername = interaction.options.getString("minecraft_username", true).trim();

  if (targetUser.bot) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Target", "You can't add a bot to a team.")] });
    return;
  }
  if (!isValidMinecraftUsername(mcUsername)) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Minecraft Username", "Must be 3-16 characters: letters, numbers, underscores only.")] });
    return;
  }

  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.editReply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)] });
    return;
  }
  if (team.status === "BANNED") {
    await interaction.editReply({ embeds: [errorEmbed("Team Banned", `**${team.name}** is currently banned — unban it first.`)] });
    return;
  }

  // Same rule as invites: a user can only ever be in one team at a time.
  const existingMembership = await prisma.teamMember.findUnique({ where: { discordId: targetUser.id } });
  if (existingMembership) {
    const already = existingMembership.teamId === team.id ? "already in this team" : "already a member of another team";
    await interaction.editReply({ embeds: [errorEmbed("Already in a Team", `<@${targetUser.id}> is ${already}.`)] });
    return;
  }

  try {
    await prisma.teamMember.create({
      data: { teamId: team.id, discordId: targetUser.id, mcUsername, role: "MEMBER" },
    });

    const guildMember = await guild.members.fetch(targetUser.id);
    await guildMember.roles.add(team.roleId);

    await interaction.editReply({
      embeds: [successEmbed("Member Added", `<@${targetUser.id}> was added to **${team.name}** directly — no invite needed.`)],
    });

    const textChannel = await guild.channels.fetch(team.textChannelId).catch(() => null);
    if (textChannel?.isTextBased()) {
      await textChannel.send({ embeds: [baseEmbed().setDescription(`🎉 <@${targetUser.id}> was added to the team by an admin.`)] });
    }

    await AuditLogService.log(guild, AuditLogService.memberJoined(team.name, `<@${targetUser.id}>`));
  } catch (err) {
    logger.error("Admin addmember failed", { err, teamId: team.id, targetUser: targetUser.id });
    await interaction.editReply({
      embeds: [errorEmbed("Add Failed", "Something went wrong adding this member. They may have joined a team in the meantime — check with `/team info`.")],
    });
  }
}
