import { REST, Routes } from "discord.js";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { teamCommand } from "./commands/team";
import { ticketCommand } from "./commands/ticket";
import { setupCommand } from "./commands/setup";

const commands = [teamCommand, ticketCommand, setupCommand].map((c) => c.data.toJSON());

export async function deployCommands(): Promise<void> {
  const rest = new REST().setToken(env.DISCORD_TOKEN);
  logger.info(`Deploying ${commands.length} slash commands to guild ${env.GUILD_ID}...`);
  await rest.put(Routes.applicationGuildCommands(env.CLIENT_ID, env.GUILD_ID), { body: commands });
  logger.info("Slash commands deployed successfully.");
}

// Allows `npm run deploy-commands` to still work as a standalone script.
if (require.main === module) {
  deployCommands().catch((err) => {
    logger.error("Failed to deploy commands", { err });
    process.exit(1);
  });
}
