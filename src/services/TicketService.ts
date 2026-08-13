import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ButtonInteraction,
  ChannelType,
  ChatInputCommandInteraction,
  Guild,
  PermissionFlagsBits,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalSubmitInteraction,
} from "discord.js";

/** Any interaction type capable of showModal() - buttons and chat input commands both qualify. */
type ModalCapableInteraction = ButtonInteraction | ChatInputCommandInteraction;
import { prisma, getGuildConfig } from "../database/client";
import { env } from "../config/env";
import { baseEmbed, errorEmbed, successEmbed } from "../utils/embeds";
import { isValidMinecraftUsername, isValidTeamName, pickRandomColor } from "../utils/validation";
import { AuditLogService } from "./AuditLogService";
import { TeamService } from "./TeamService";
import { LeaderboardService } from "./LeaderboardService";
import { logger } from "../utils/logger";

export class TicketService {
  /** Opens the Minecraft-username modal when the panel button is clicked. */
  static async createTicketFromPanel(interaction: ModalCapableInteraction): Promise<void> {
    const existing = await prisma.ticket.findFirst({ where: { requesterId: interaction.user.id, status: "PENDING" } });
    if (existing) {
      await interaction.reply({
        embeds: [errorEmbed("Ticket Already Open", `You already have an open request: <#${existing.channelId}>`)],
        ephemeral: true,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId("ticket_mc_username_modal")
      .setTitle("Team Creation Request")
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("team_name")
            .setLabel("Desired Team Name")
            .setStyle(TextInputStyle.Short)
            .setMinLength(2)
            .setMaxLength(32)
            .setRequired(true),
        ),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("mc_username")
            .setLabel("Your Minecraft Username")
            .setStyle(TextInputStyle.Short)
            .setMinLength(3)
            .setMaxLength(16)
            .setRequired(true),
        ),
      );

    await interaction.showModal(modal);
  }

  static async handleModalSubmit(interaction: ModalSubmitInteraction): Promise<void> {
    if (interaction.customId !== "ticket_mc_username_modal") return;
    const teamName = interaction.fields.getTextInputValue("team_name").trim();
    const mcUsername = interaction.fields.getTextInputValue("mc_username").trim();

    const nameCheck = isValidTeamName(teamName);
    if (!nameCheck.ok) {
      await interaction.reply({ embeds: [errorEmbed("Invalid Team Name", nameCheck.reason)], ephemeral: true });
      return;
    }
    if (!isValidMinecraftUsername(mcUsername)) {
      await interaction.reply({
        embeds: [errorEmbed("Invalid Username", "Must be 3-16 characters: letters, numbers, underscores only.")],
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    const userId = interaction.user.id;

    // Catch obvious dead-ends up front so we don't open a ticket that can never be auto-approved.
    const [duplicate, existingLeaderTeam, existingMembership] = await Promise.all([
      prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } }),
      prisma.team.findUnique({ where: { leaderDiscordId: userId } }),
      prisma.teamMember.findUnique({ where: { discordId: userId } }),
    ]);
    if (duplicate) {
      await interaction.editReply({ embeds: [errorEmbed("Team Name Taken", `A team named **${teamName}** already exists. Try again with a different name.`)] });
      return;
    }
    if (existingLeaderTeam) {
      await interaction.editReply({ embeds: [errorEmbed("Already a Leader", "You already lead a team.")] });
      return;
    }
    if (existingMembership) {
      await interaction.editReply({ embeds: [errorEmbed("Already in a Team", "You're already a member of another team.")] });
      return;
    }

    const guild = interaction.guild!;
    const config = await getGuildConfig();
    const categoryId = config.ticketCategoryId || env.TICKET_CATEGORY_ID || undefined;

    const channel = await guild.channels.create({
      name: `ticket-${interaction.user.username}`.toLowerCase().slice(0, 90),
      type: ChannelType.GuildText,
      parent: categoryId,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        {
          id: userId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        },
        {
          id: guild.client.user!.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels],
        },
        ...(config.adminRoleId || env.ADMIN_ROLE_ID
          ? [{ id: (config.adminRoleId || env.ADMIN_ROLE_ID) as string, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }]
          : []),
      ],
    });

    const ticket = await prisma.ticket.create({
      data: { channelId: channel.id, requesterId: userId, teamName, mcUsername },
    });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ticket_approve_${ticket.id}`).setLabel("Approve").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ticket_reject_${ticket.id}`).setLabel("Reject").setEmoji("❌").setStyle(ButtonStyle.Danger),
    );

    await channel.send({
      content: `<@${userId}>`,
      embeds: [
        baseEmbed()
          .setTitle("Team Creation Request")
          .setDescription("Approving this will **automatically** create the team's role, category, text channel, and voice channel.")
          .addFields(
            { name: "User", value: `<@${userId}>`, inline: true },
            { name: "Team Name", value: teamName, inline: true },
            { name: "Minecraft Username", value: mcUsername, inline: true },
            { name: "Status", value: "Pending", inline: true },
          ),
      ],
      components: [row],
    });

    await interaction.editReply({ embeds: [successEmbed("Ticket Created", `Your request is open: <#${channel.id}>`)] });
  }

  static async resolveTicket(interaction: ButtonInteraction, ticketId: string, approve: boolean): Promise<void> {
    const ticket = await prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket || ticket.status !== "PENDING") {
      await interaction.reply({ embeds: [errorEmbed("Already Handled", "This ticket has already been resolved.")], ephemeral: true });
      return;
    }

    await prisma.ticket.update({
      where: { id: ticketId },
      data: { status: approve ? "APPROVED" : "REJECTED", handledBy: interaction.user.id, handledAt: new Date() },
    });

    if (!approve) {
      await interaction.update({
        embeds: [baseEmbed().setTitle("❌ Team Creation Request Rejected").setDescription(`<@${ticket.requesterId}>'s request was rejected.`)],
        components: [],
      });
      await AuditLogService.log(interaction.guild!, AuditLogService.permissionDecision(`<@${ticket.requesterId}>`, false, `<@${interaction.user.id}>`));
      logger.info("Ticket resolved", { ticketId, approve });
      return;
    }

    // --- Approval path: try to auto-create the team's role + category + channels right away. ---
    const guild = interaction.guild!;
    let failureReason: string | null = null;

    if (!ticket.teamName) {
      failureReason = "No team name was captured for this request.";
    } else {
      const [duplicate, existingLeaderTeam, existingMembership] = await Promise.all([
        prisma.team.findUnique({ where: { nameLower: ticket.teamName.toLowerCase() } }),
        prisma.team.findUnique({ where: { leaderDiscordId: ticket.requesterId } }),
        prisma.teamMember.findUnique({ where: { discordId: ticket.requesterId } }),
      ]);
      if (duplicate) failureReason = `A team named **${ticket.teamName}** already exists.`;
      else if (existingLeaderTeam) failureReason = "The requester already leads another team.";
      else if (existingMembership) failureReason = "The requester is already a member of another team.";
    }

    let createdTeam: Awaited<ReturnType<typeof TeamService.createTeam>> | null = null;
    if (!failureReason) {
      try {
        createdTeam = await TeamService.createTeam({
          guild,
          teamName: ticket.teamName!,
          color: pickRandomColor(),
          leaderDiscordId: ticket.requesterId,
          leaderMcUsername: ticket.mcUsername,
          createdBy: interaction.user.id,
        });
      } catch (err) {
        logger.error("Automatic team creation from ticket approval failed", { err, ticketId });
        failureReason = "Something went wrong creating the Discord resources (role/category/channels).";
      }
    }

    if (createdTeam) {
      await interaction.update({
        embeds: [
          baseEmbed()
            .setTitle("✅ Team Created")
            .setDescription(
              `**${createdTeam.name}** was created automatically for <@${ticket.requesterId}>.\n\n` +
                `<#${createdTeam.textChannelId}> • <#${createdTeam.voiceChannelId}> • <@&${createdTeam.roleId}>`,
            ),
        ],
        components: [],
      });
      await AuditLogService.log(guild, AuditLogService.teamCreated(createdTeam.name, `<@${ticket.requesterId}>`, createdTeam.color));
      logger.info("Ticket resolved with automatic team creation", { ticketId, teamId: createdTeam.id });

      // New team joins the standings at 0 points — keep the auto leaderboard in sync,
      // same as the manual /team create path does.
      LeaderboardService.refresh(guild).catch((err) => logger.error("Leaderboard refresh failed after ticket auto team creation", { err }));
      return;
    }

    // --- Fallback: auto-creation wasn't possible, so grant manual `/team create` permission instead. ---
    await prisma.teamCreatePermission.upsert({
      where: { discordId: ticket.requesterId },
      create: { discordId: ticket.requesterId, grantedBy: interaction.user.id },
      update: { grantedBy: interaction.user.id, grantedAt: new Date(), used: false, expiresAt: null },
    });

    await interaction.update({
      embeds: [
        baseEmbed()
          .setTitle("⚠️ Approved — Manual Creation Needed")
          .setDescription(
            `${failureReason}\n\n<@${ticket.requesterId}> has been granted permission to run \`/team create\` themselves to finish setting up their team.`,
          ),
      ],
      components: [],
    });

    await AuditLogService.log(guild, AuditLogService.permissionDecision(`<@${ticket.requesterId}>`, true, `<@${interaction.user.id}>`));
    logger.info("Ticket resolved, fell back to manual creation permission", { ticketId, failureReason });
  }

  static async closeTicket(interaction: ChatInputCommandInteraction): Promise<void> {
    const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId! } });
    if (!ticket) {
      await interaction.reply({ embeds: [errorEmbed("Not a Ticket", "This isn't a ticket channel.")], ephemeral: true });
      return;
    }

    await prisma.ticket.update({ where: { id: ticket.id }, data: { status: "CLOSED" } });
    await interaction.reply({ embeds: [successEmbed("Ticket Closing", "This channel will be deleted shortly.")] });

    setTimeout(() => {
      interaction.channel?.delete().catch(() => null);
    }, 5000);
  }

  static async postPanel(guild: Guild, channelId: string): Promise<void> {
    const channel = await guild.channels.fetch(channelId);
    if (!channel || !channel.isTextBased()) throw new Error("Channel is not text-based");

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("ticket_create_panel").setLabel("Create Team Request").setEmoji("🎫").setStyle(ButtonStyle.Primary),
    );

    await channel.send({
      embeds: [
        baseEmbed()
          .setTitle("🎫 Team Creation Request")
          .setDescription("Want to create your own Minecraft team?\n\nClick the button below to open a request."),
      ],
      components: [row],
    });
  }
}
