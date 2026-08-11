import { Collection } from "discord.js";
import { Command } from "../types";
import { teamCommand } from "../commands/team";
import { ticketCommand } from "../commands/ticket";
import { setupCommand } from "../commands/setup";

export function loadCommands(): Collection<string, Command> {
  const commands = new Collection<string, Command>();
  for (const cmd of [teamCommand, ticketCommand, setupCommand]) {
    commands.set(cmd.data.name, cmd);
  }
  return commands;
}
