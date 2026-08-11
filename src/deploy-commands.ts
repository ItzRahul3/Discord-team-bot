import { REST, Routes } from "discord.js";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { teamCommand } from "./commands/team";
import { ticketCommand } from "./commands/ticket";
import { setupCommand } from "./commands/setup";

const commands = [teamCommand, ticketCommand, setupCommand].map((c) => c.data.toJSON());

const rest = new REST().setToken(env.DISCORD_TOKEN);

(async () => {
  try {
    logger.info(`Deploying ${commands.length} slash commands to guild ${env.GUILD_ID}...`);
    await rest.put(Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID), { body: commands });
    logger.info("Slash commands deployed successfully.");
  } catch (err) {
    logger.error("Failed to deploy commands", { err });
    process.exit(1);
  }
})();
