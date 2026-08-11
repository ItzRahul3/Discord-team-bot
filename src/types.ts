import { ChatInputCommandInteraction, Client, Collection, RESTPostAPIChatInputApplicationCommandsJSONBody } from "discord.js";

/**
 * Loosely typed to accept any SlashCommandBuilder variant (plain, subcommands-only,
 * with setDefaultMemberPermissions applied, etc.) — discord.js narrows the builder's
 * type after each chained call, which gets unwieldy to express precisely here.
 * `.toJSON()` and `.name` are guaranteed to exist on all of them.
 */
export interface Command {
  data: { name: string; toJSON: () => RESTPostAPIChatInputApplicationCommandsJSONBody };
  execute: (interaction: ChatInputCommandInteraction) => Promise<void>;
}

export interface BotClient extends Client {
  commands: Collection<string, Command>;
}
