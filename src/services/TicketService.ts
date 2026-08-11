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
import { isValidMinecraftUsername } from "../utils/validation";
import { AuditLogService } from "./AuditLogService";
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
    const mcUsername = interaction.fields.getTextInputValue("mc_username").trim();

    if (!isValidMinecraftUsername(mcUsername)) {
      await interaction.reply({
        embeds: [errorEmbed("Invalid Username", "Must be 3-16 characters: letters, numbers, underscores only.")],
        ephemeral: true,
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });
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
          id: interaction.user.id,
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
      data: { channelId: channel.id, requesterId: interaction.user.id, mcUsername },
    });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`ticket_approve_${ticket.id}`).setLabel("Approve").setEmoji("✅").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ticket_reject_${ticket.id}`).setLabel("Reject").setEmoji("❌").setStyle(ButtonStyle.Danger),
    );

    await channel.send({
      content: `<@${interaction.user.id}>`,
      embeds: [
        baseEmbed()
          .setTitle("Team Creation Request")
          .addFields(
            { name: "User", value: `<@${interaction.user.id}>`, inline: true },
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

    if (approve) {
      await prisma.teamCreatePermission.upsert({
        where: { discordId: ticket.requesterId },
        create: { discordId: ticket.requesterId, grantedBy: interaction.user.id },
        update: { grantedBy: interaction.user.id, grantedAt: new Date(), used: false, expiresAt: null },
      });
    }

    await interaction.update({
      embeds: [
        baseEmbed()
          .setTitle(approve ? "✅ Team Creation Permission Granted" : "❌ Team Creation Request Rejected")
          .setDescription(
            approve
              ? `<@${ticket.requesterId}> can now create their team using \`/team create\`.`
              : `<@${ticket.requesterId}>'s request was rejected.`,
          ),
      ],
      components: [],
    });

    await AuditLogService.log(
      interaction.guild!,
      AuditLogService.permissionDecision(`<@${ticket.requesterId}>`, approve, `<@${interaction.user.id}>`),
    );

    logger.info("Ticket resolved", { ticketId, approve });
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
