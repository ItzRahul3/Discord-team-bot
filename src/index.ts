import { Client, GatewayIntentBits, Partials } from "discord.js";
import { env } from "./config/env";
import { logger } from "./utils/logger";
import { loadCommands } from "./handlers/commandHandler";
import { BotClient } from "./types";
import * as readyEvent from "./events/ready";
import * as interactionCreateEvent from "./events/interactionCreate";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  partials: [Partials.Channel], // required so DM-based invite accept/decline works
}) as BotClient;

client.commands = loadCommands();

client.once(readyEvent.name, readyEvent.execute);
client.on(interactionCreateEvent.name, interactionCreateEvent.execute);

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason });
});

client.login(env.DISCORD_TOKEN).catch((err) => {
  logger.error("Failed to log in — check DISCORD_TOKEN", { err });
  process.exit(1);
});
