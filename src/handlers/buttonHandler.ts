import { ButtonInteraction } from "discord.js";
import { InviteService } from "../services/InviteService";
import { TeamService } from "../services/TeamService";
import { prisma } from "../database/client";
import { errorEmbed, successEmbed, baseEmbed } from "../utils/embeds";
import { AuditLogService } from "../services/AuditLogService";
import { LeaderboardService } from "../services/LeaderboardService";
import { isAdmin } from "../permissions/checks";
import { logger } from "../utils/logger";

export async function handleButtonInteraction(interaction: ButtonInteraction): Promise<void> {
  const id = interaction.customId;

  if (id.startsWith("invite_accept_")) return handleInviteAccept(interaction, id.replace("invite_accept_", ""));
  if (id.startsWith("invite_decline_")) return handleInviteDecline(interaction, id.replace("invite_decline_", ""));
  if (id.startsWith("ticket_approve_")) return handleTicketDecision(interaction, id.replace("ticket_approve_", ""), true);
  if (id.startsWith("ticket_reject_")) return handleTicketDecision(interaction, id.replace("ticket_reject_", ""), false);
  if (id === "ticket_create_panel") return handleTicketPanelClick(interaction);
  if (id.startsWith("team_delete_confirm_")) return handleDeleteConfirm(interaction, id.replace("team_delete_confirm_", ""));
  if (id === "team_delete_cancel") {
    await interaction.update({ content: "Cancelled.", embeds: [], components: [] });
    return;
  }
  if (id.startsWith("team_leave_confirm_")) return handleLeaveConfirm(interaction, id.replace("team_leave_confirm_", ""));
  if (id === "team_leave_cancel") {
    await interaction.update({ content: "Cancelled.", embeds: [], components: [] });
    return;
  }
}

async function handleInviteAccept(interaction: ButtonInteraction, inviteId: string) {
  await interaction.deferUpdate();

  // Look up which guild this invite belongs to BEFORE touching guild-scoped APIs —
  // a bot in more than one server can't safely assume guilds.cache.first() is the
  // right one (that caused "Unknown Member" errors when the bot joined a 2nd guild).
  const inviteRecord = await prisma.teamInvite.findUnique({ where: { id: inviteId }, select: { guildId: true } });
  if (!inviteRecord?.guildId) {
    await interaction.editReply({
      embeds: [errorEmbed("Invite Outdated", "This invitation predates a bot update and can't be resolved automatically. Please ask to be invited again.")],
      components: [],
    });
    return;
  }

  const guild = await interaction.client.guilds.fetch(inviteRecord.guildId).catch(() => null);
  if (!guild) {
    await interaction.editReply({ embeds: [errorEmbed("Server Not Found", "I'm no longer in the server this invite was sent from.")], components: [] });
    return;
  }

  try {
    const invite = await InviteService.acceptInvite(guild, inviteId);
    const team = await prisma.team.findUniqueOrThrow({ where: { id: invite.teamId } });
    const member = await guild.members.fetch(interaction.user.id);
    await member.roles.add(team.roleId);

    await interaction.editReply({ embeds: [successEmbed("Joined!", `You joined **${team.name}** successfully!`)], components: [] });

    const textChannel = await guild.channels.fetch(team.textChannelId).catch(() => null);
    if (textChannel?.isTextBased()) {
      await textChannel.send({ embeds: [baseEmbed().setDescription(`🎉 <@${interaction.user.id}> has joined the team!`)] });
    }
    await AuditLogService.log(guild, AuditLogService.memberJoined(team.name, `<@${interaction.user.id}>`));
  } catch (err: any) {
    const message = String(err?.message ?? err);
    let reason = "Something went wrong accepting this invite.";
    if (message.includes("INVITE_EXPIRED")) reason = "This invitation has expired.";
    else if (message.includes("ALREADY_IN_TEAM")) reason = "You're already a member of a team.";
    else if (message.includes("INVITE_NOT_PENDING")) reason = "This invitation is no longer valid.";
    else logger.error("Invite accept failed", { err });

    await interaction.editReply({ embeds: [errorEmbed("Couldn't Join Team", reason)], components: [] });
  }
}

async function handleInviteDecline(interaction: ButtonInteraction, inviteId: string) {
  await interaction.deferUpdate();
  const invite = await prisma.teamInvite.findUnique({ where: { id: inviteId }, include: { team: true } });
  await InviteService.declineInvite(inviteId).catch(() => null);
  await interaction.editReply({
    content: `You declined the invitation to join ${invite?.team.name ?? "the team"}.`,
    embeds: [],
    components: [],
  });
}

async function handleTicketPanelClick(interaction: ButtonInteraction) {
  // Delegated to TicketService via dynamic import to avoid circular deps.
  const { TicketService } = await import("../services/TicketService");
  await TicketService.createTicketFromPanel(interaction);
}

async function handleTicketDecision(interaction: ButtonInteraction, ticketId: string, approve: boolean) {
  const guildMember = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(guildMember))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can approve/reject tickets.")], ephemeral: true });
    return;
  }
  const { TicketService } = await import("../services/TicketService");
  await TicketService.resolveTicket(interaction, ticketId, approve);
}

async function handleDeleteConfirm(interaction: ButtonInteraction, teamId: string) {
  await interaction.deferUpdate();
  const guild = interaction.guild!;
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) {
    await interaction.editReply({ embeds: [errorEmbed("Team Not Found", "This team no longer exists.")], components: [] });
    return;
  }
  await TeamService.deleteTeam(guild, teamId);
  await interaction.editReply({ embeds: [successEmbed("Team Deleted", `**${team.name}** has been permanently deleted.`)], components: [] });
  await AuditLogService.log(guild, AuditLogService.teamDeleted(team.name, `<@${interaction.user.id}>`));

  // Deleted team must drop off the auto leaderboard immediately.
  LeaderboardService.refresh(guild).catch((err) => logger.error("Leaderboard refresh failed after team deletion", { err }));
}

async function handleLeaveConfirm(interaction: ButtonInteraction, teamId: string) {
  await interaction.deferUpdate();
  const guild = interaction.guild!;
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team) {
    await interaction.editReply({ embeds: [errorEmbed("Team Not Found", "This team no longer exists.")], components: [] });
    return;
  }

  await prisma.teamMember.delete({ where: { discordId: interaction.user.id } }).catch(() => null);
  const member = await guild.members.fetch(interaction.user.id).catch(() => null);
  await member?.roles.remove(team.roleId).catch(() => null);

  await interaction.editReply({ embeds: [successEmbed("Left Team", `You left **${team.name}**.`)], components: [] });
  const textChannel = await guild.channels.fetch(team.textChannelId).catch(() => null);
  if (textChannel?.isTextBased()) {
    await textChannel.send({ embeds: [baseEmbed().setDescription(`👋 <@${interaction.user.id}> has left the team.`)] });
  }
  await AuditLogService.log(guild, AuditLogService.memberLeft(team.name, `<@${interaction.user.id}>`));
}
