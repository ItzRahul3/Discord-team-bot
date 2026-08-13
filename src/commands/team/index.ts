import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { Command } from "../../types";

import { handleCreate } from "./create";
import { handleInfo } from "./info";
import { handleMembers } from "./members";
import { handleInvite } from "./invite";
import { handleLeave } from "./leave";
import { handleMe } from "./me";
import { handleLeaderboard } from "./leaderboard";
import { handleSearch } from "./search";
import { handlePointsAdd, handlePointsRemove, handlePointsSet } from "./points";
import { handleDelete } from "./delete";
import { handleRename } from "./rename";
import { handleColor } from "./color";
import { handleTransfer } from "./transfer";
import { handleRepair } from "./repair";
import { handleUsername } from "./username";
import { handleBan, handleUnban } from "./ban";
import { handleAddMember } from "./addmember";

const data = new SlashCommandBuilder()
  .setName("team")
  .setDescription("Minecraft team management")
  .addSubcommand((sub) =>
    sub
      .setName("create")
      .setDescription("Create a new team (requires approved permission — admins can create on someone's behalf)")
      .addStringOption((o) => o.setName("name").setDescription("Team name").setRequired(true))
      .addStringOption((o) => o.setName("color").setDescription("Hex (#FF0000) or a color name like red, blue, teal").setRequired(true))
      .addStringOption((o) => o.setName("minecraft_username").setDescription("Leader's Minecraft username").setRequired(true))
      .addUserOption((o) => o.setName("leader").setDescription("Admin only: create this team for another user, who becomes leader").setRequired(false)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("info")
      .setDescription("View team info (all teams or a specific one)")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(false)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("members")
      .setDescription("List a team's members")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("invite")
      .setDescription("Invite a player to your team")
      .addUserOption((o) => o.setName("user").setDescription("Discord user to invite").setRequired(true))
      .addStringOption((o) => o.setName("minecraft_username").setDescription("Their Minecraft username").setRequired(true)),
  )
  .addSubcommand((sub) => sub.setName("leave").setDescription("Leave your current team"))
  .addSubcommand((sub) => sub.setName("me").setDescription("View your team status"))
  .addSubcommand((sub) => sub.setName("leaderboard").setDescription("View the team points leaderboard"))
  .addSubcommand((sub) =>
    sub
      .setName("search")
      .setDescription("Search for a team by name")
      .addStringOption((o) => o.setName("name").setDescription("Search text").setRequired(true)),
  )
  .addSubcommandGroup((group) =>
    group
      .setName("points")
      .setDescription("Admin: manage team points")
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Add points to a team")
          .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
          .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1))
          .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Remove points from a team")
          .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
          .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(1))
          .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true)),
      )
      .addSubcommand((sub) =>
        sub
          .setName("set")
          .setDescription("Set a team's points")
          .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
          .addIntegerOption((o) => o.setName("amount").setDescription("Amount").setRequired(true).setMinValue(0))
          .addStringOption((o) => o.setName("reason").setDescription("Reason").setRequired(true)),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName("delete")
      .setDescription("Admin: delete a team permanently")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("rename")
      .setDescription("Admin: rename a team")
      .addStringOption((o) => o.setName("team").setDescription("Current team name").setRequired(true))
      .addStringOption((o) => o.setName("new_name").setDescription("New team name").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("color")
      .setDescription("Admin: change a team's color")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
      .addStringOption((o) => o.setName("color").setDescription("Hex (#00FF00) or a color name like red, blue, teal").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("ban")
      .setDescription("Admin: ban a team (locks their channels, removes them from the leaderboard)")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
      .addStringOption((o) => o.setName("reason").setDescription("Reason for the ban").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("unban")
      .setDescription("Admin: unban a team, restoring their channel access")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("transfer")
      .setDescription("Transfer team leadership to another member")
      .addUserOption((o) => o.setName("user").setDescription("New leader").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("repair")
      .setDescription("Admin: recreate missing Discord resources for a team")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("username")
      .setDescription("Update a Minecraft username (yours, or a member's if you're admin)")
      .addStringOption((o) => o.setName("new_username").setDescription("New Minecraft username").setRequired(true))
      .addUserOption((o) => o.setName("user").setDescription("Member to update (admin only)").setRequired(false)),
  )
  .addSubcommand((sub) =>
    sub
      .setName("addmember")
      .setDescription("Admin: add a member directly to a team, no DM invite needed")
      .addStringOption((o) => o.setName("team").setDescription("Team name").setRequired(true))
      .addUserOption((o) => o.setName("member").setDescription("Discord user to add").setRequired(true))
      .addStringOption((o) => o.setName("minecraft_username").setDescription("Their Minecraft username").setRequired(true)),
  );

async function execute(interaction: ChatInputCommandInteraction): Promise<void> {
  const group = interaction.options.getSubcommandGroup(false);
  const sub = interaction.options.getSubcommand();

  if (group === "points") {
    if (sub === "add") return handlePointsAdd(interaction);
    if (sub === "remove") return handlePointsRemove(interaction);
    if (sub === "set") return handlePointsSet(interaction);
    return;
  }

  switch (sub) {
    case "create":
      return handleCreate(interaction);
    case "info":
      return handleInfo(interaction);
    case "members":
      return handleMembers(interaction);
    case "invite":
      return handleInvite(interaction);
    case "leave":
      return handleLeave(interaction);
    case "me":
      return handleMe(interaction);
    case "leaderboard":
      return handleLeaderboard(interaction);
    case "search":
      return handleSearch(interaction);
    case "delete":
      return handleDelete(interaction);
    case "ban":
      return handleBan(interaction);
    case "unban":
      return handleUnban(interaction);
    case "rename":
      return handleRename(interaction);
    case "color":
      return handleColor(interaction);
    case "transfer":
      return handleTransfer(interaction);
    case "repair":
      return handleRepair(interaction);
    case "username":
      return handleUsername(interaction);
    case "addmember":
      return handleAddMember(interaction);
  }
}

export const teamCommand: Command = { data, execute };
