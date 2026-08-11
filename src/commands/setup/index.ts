import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, ChannelType } from "discord.js";
import { Command } from "../../types";
import { prisma, getGuildConfig } from "../../database/client";
import { errorEmbed, successEmbed, baseEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { TicketService } from "../../services/TicketService";

const REQUIRED_PERMISSIONS = [
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ManageMessages,
];

const data = new SlashCommandBuilder()
  .setName("setup")
  .setDescription("Admin: configure Yakuza Teams for this server")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName("roles")
      .setDescription("Set the admin/super-admin roles")
      .addRoleOption((o) => o.setName("admin_role").setDescription("Admin role").setRequired(true))
      .addRoleOption((o) => o.setName("super_admin_role").setDescription("Super admin role").setRequired(false)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("logs")
      .setDescription("Set the audit log channel")
      .addChannelOption((o) => o.setName("channel").setDescription("Log channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("ticket")
      .setDescription("Set up the ticket panel")
      .addChannelOption((o) => o.setName("panel_channel").setDescription("Where the panel message is posted").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addChannelOption((o) => o.setName("ticket_category").setDescription("Category new ticket channels go under").addChannelTypes(ChannelType.GuildCategory).setRequired(false)),
  )
  .addSubcommand((sub) => sub.setName("check").setDescription("Check the bot's current permissions in this server"));

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can run setup commands.")], ephemeral: true });
    return;
  }

  const sub = interaction.options.getSubcommand();
  const guild = interaction.guild!;

  if (sub === "check") {
    const botMember = await guild.members.fetchMe();
    const missing = REQUIRED_PERMISSIONS.filter((p) => !botMember.permissions.has(p));
    if (missing.length > 0) {
      await interaction.reply({
        embeds: [errorEmbed("Missing Permissions", `I need the following permissions:\n${missing.map((_, i) => `• Permission #${i + 1}`).join("\n")}`)],
        ephemeral: true,
      });
      return;
    }
    await interaction.reply({ embeds: [successEmbed("All Good", "I have all required permissions in this server.")], ephemeral: true });
    return;
  }

  if (sub === "roles") {
    const adminRole = interaction.options.getRole("admin_role", true);
    const superAdminRole = interaction.options.getRole("super_admin_role", false);
    await prisma.guildConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", adminRoleId: adminRole.id, superAdminRoleId: superAdminRole?.id },
      update: { adminRoleId: adminRole.id, ...(superAdminRole ? { superAdminRoleId: superAdminRole.id } : {}) },
    });
    await interaction.reply({ embeds: [successEmbed("Roles Configured", `Admin role: <@&${adminRole.id}>`)], ephemeral: true });
    return;
  }

  if (sub === "logs") {
    const channel = interaction.options.getChannel("channel", true);
    await prisma.guildConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", teamLogChannelId: channel.id },
      update: { teamLogChannelId: channel.id },
    });
    await interaction.reply({ embeds: [successEmbed("Log Channel Set", `Audit logs will post in <#${channel.id}>.`)], ephemeral: true });
    return;
  }

  if (sub === "ticket") {
    const panelChannel = interaction.options.getChannel("panel_channel", true);
    const ticketCategory = interaction.options.getChannel("ticket_category", false);

    await prisma.guildConfig.upsert({
      where: { id: "singleton" },
      create: { id: "singleton", ticketPanelChannelId: panelChannel.id, ticketCategoryId: ticketCategory?.id },
      update: { ticketPanelChannelId: panelChannel.id, ...(ticketCategory ? { ticketCategoryId: ticketCategory.id } : {}) },
    });

    await TicketService.postPanel(guild, panelChannel.id);
    await interaction.reply({ embeds: [successEmbed("Ticket Panel Posted", `Panel posted in <#${panelChannel.id}>.`)], ephemeral: true });
    return;
  }
}

export const setupCommand: Command = { data, execute };
