import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed, baseEmbed } from "../../utils/embeds";
import { isValidMinecraftUsername } from "../../utils/validation";
import { InviteService } from "../../services/InviteService";
import { logger } from "../../utils/logger";

export async function handleInvite(interaction: ChatInputCommandInteraction): Promise<void> {
  await interaction.deferReply({ ephemeral: true });
  const inviter = interaction.user;
  const targetUser = interaction.options.getUser("user", true);
  const mcUsername = interaction.options.getString("minecraft_username", true).trim();

  if (targetUser.bot) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Target", "You can't invite bots.")] });
    return;
  }
  if (targetUser.id === inviter.id) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Target", "You can't invite yourself.")] });
    return;
  }
  if (!isValidMinecraftUsername(mcUsername)) {
    await interaction.editReply({ embeds: [errorEmbed("Invalid Minecraft Username", "Must be 3-16 characters: letters, numbers, underscores only.")] });
    return;
  }

  const inviterMembership = await prisma.teamMember.findUnique({ where: { discordId: inviter.id }, include: { team: true } });
  if (!inviterMembership) {
    await interaction.editReply({ embeds: [errorEmbed("No Team", "You must be in a team to invite people.")] });
    return;
  }

  const targetMembership = await prisma.teamMember.findUnique({ where: { discordId: targetUser.id } });
  if (targetMembership) {
    await interaction.editReply({ embeds: [errorEmbed("Already in a Team", "This user is already in a team.")] });
    return;
  }

  const existingPending = await prisma.teamInvite.findFirst({
    where: { inviteeDiscordId: targetUser.id, status: "PENDING" },
  });
  if (existingPending) {
    await interaction.editReply({ embeds: [errorEmbed("Pending Invite Exists", "This user already has a pending invitation.")] });
    return;
  }

  const invite = await InviteService.createInvite({
    teamId: inviterMembership.teamId,
    guildId: interaction.guild!.id,
    inviterDiscordId: inviter.id,
    inviteeDiscordId: targetUser.id,
    mcUsername,
  });

  const dmEmbed = baseEmbed()
    .setTitle("🎮 Team Invitation")
    .addFields(
      { name: "Team", value: inviterMembership.team.name, inline: true },
      { name: "Team Leader", value: `<@${inviterMembership.team.leaderDiscordId}>`, inline: true },
      { name: "Minecraft Username", value: mcUsername, inline: true },
    )
    .setDescription("Do you want to join this team? This invite expires in 24 hours.");

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`invite_accept_${invite.id}`).setLabel("Accept").setEmoji("✅").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`invite_decline_${invite.id}`).setLabel("Decline").setEmoji("❌").setStyle(ButtonStyle.Danger),
  );

  try {
    await targetUser.send({ embeds: [dmEmbed], components: [row] });
    await interaction.editReply({ embeds: [successEmbed("Invite Sent", `Invitation sent to <@${targetUser.id}> via DM.`)] });
  } catch (err) {
    logger.warn("Could not DM invite target", { err, targetUser: targetUser.id });
    await prisma.teamInvite.update({ where: { id: invite.id }, data: { status: "CANCELLED" } });
    await interaction.editReply({
      embeds: [errorEmbed("Couldn't DM User", "This user has DMs disabled. Ask them to enable DMs from server members and try again.")],
    });
  }
}
