import { Events, Interaction } from "discord.js";
import { BotClient } from "../types";
import { errorEmbed } from "../utils/embeds";
import { logger } from "../utils/logger";
import { handleButtonInteraction } from "../handlers/buttonHandler";
import { TicketService } from "../services/TicketService";

export const name = Events.InteractionCreate;

export async function execute(interaction: Interaction): Promise<void> {
  const client = interaction.client as BotClient;

  try {
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      await command.execute(interaction);
      return;
    }

    if (interaction.isButton()) {
      await handleButtonInteraction(interaction);
      return;
    }

    if (interaction.isModalSubmit()) {
      await TicketService.handleModalSubmit(interaction);
      return;
    }
  } catch (err) {
    logger.error("Unhandled interaction error", { err, customId: (interaction as any).customId, command: (interaction as any).commandName });

    const payload = { embeds: [errorEmbed("Something Went Wrong", "An unexpected error occurred. Please try again.")], ephemeral: true } as const;
    try {
      if (interaction.isRepliable()) {
        if (interaction.replied || interaction.deferred) {
          await interaction.followUp(payload);
        } else {
          await interaction.reply(payload);
        }
      }
    } catch (nested) {
      logger.error("Failed to send error response", { nested });
    }
  }
}
