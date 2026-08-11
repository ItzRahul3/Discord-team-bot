import { Events, Client } from "discord.js";
import { logger } from "../utils/logger";
import { InviteService } from "../services/InviteService";

export const name = Events.ClientReady;
export const once = true;

export async function execute(client: Client): Promise<void> {
  logger.info(`Logged in as ${client.user?.tag}`);

  // Sweep expired invites every 15 minutes so stale ones don't linger as "pending".
  setInterval(() => {
    InviteService.expireStaleInvites().catch((err) => logger.error("Invite sweep failed", { err }));
  }, 15 * 60 * 1000);
}
