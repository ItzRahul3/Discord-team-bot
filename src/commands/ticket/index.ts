import { SlashCommandBuilder, ChatInputCommandInteraction } from "discord.js";
import { Command } from "../../types";
import { TicketService } from "../../services/TicketService";
import { errorEmbed } from "../../utils/embeds";
import { prisma } from "../../database/client";

const data = new SlashCommandBuilder()
  .setName("ticket")
  .setDescription("Open or manage a team-creation support ticket")
  .addSubcommand((sub) => sub.setName("create").setDescription("Open a team creation request"))
  .addSubcommand((sub) => sub.setName("close").setDescription("Close this ticket (inside a ticket channel)"));

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const sub = interaction.options.getSubcommand();

  if (sub === "create") {
    const existing = await prisma.ticket.findFirst({ where: { requesterId: interaction.user.id, status: "PENDING" } });
    if (existing) {
      await interaction.reply({
        embeds: [errorEmbed("Ticket Already Open", `You already have an open request: <#${existing.channelId}>`)],
        ephemeral: true,
      });
      return;
    }
    // Reuse the same modal flow as the panel button for a single, consistent code path.
    await TicketService.createTicketFromPanel(interaction);
    return;
  }

  if (sub === "close") {
    await TicketService.closeTicket(interaction);
  }
}

export const ticketCommand: Command = { data, execute };
