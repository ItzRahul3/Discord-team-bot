import { Events, Client } from "discord.js";
import { logger } from "../utils/logger";
import { InviteService } from "../services/InviteService";
import { LeaderboardService } from "../services/LeaderboardService";
import { deployCommands } from "../deploy-commands";

export const name = Events.ClientReady;
export const once = true;

export async function execute(client: Client): Promise<void> {
  logger.info(`Logged in as ${client.user?.tag}`);

  // Keep slash commands in sync with the code on every restart.
  deployCommands().catch((err) => logger.error("Auto slash-command deploy failed", { err }));

  // Sweep expired invites every 15 minutes so stale ones don't linger as "pending".
  setInterval(() => {
    InviteService.expireStaleInvites().catch((err) => logger.error("Invite sweep failed", { err }));
  }, 15 * 60 * 1000);

  // Resync the leaderboard message on restart (single-guild bot — see README §11) in case
  // points changed, or the message/channel was deleted, while the bot was offline.
  const guild = client.guilds.cache.first();
  if (guild) {
    LeaderboardService.refresh(guild).catch((err) => logger.error("Startup leaderboard refresh failed", { err }));
  }
}
