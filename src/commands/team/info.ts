import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";
import { PointService } from "../../services/PointService";

export async function handleInfo(interaction: ChatInputCommandInteraction): Promise<void> {
  const teamName = interaction.options.getString("team", false);

  if (!teamName) {
    const teams = await PointService.getLeaderboard();
    if (teams.length === 0) {
      await interaction.reply({ embeds: [errorEmbed("No Teams Yet", "No teams have been created.")] });
      return;
    }

    const embed = baseEmbed().setTitle("🏆 All Teams");
    teams.forEach((t, i) => {
      embed.addFields({
        name: `${i + 1}. ${t.name}`,
        value: `Leader: <@${t.leaderDiscordId}>\nMembers: ${t._count.members}\nPoints: ${t.points}\nRank: #${i + 1}`,
        inline: true,
      });
    });
    await interaction.reply({ embeds: [embed] });
    return;
  }

  const team = await prisma.team.findUnique({
    where: { nameLower: teamName.toLowerCase() },
    include: { members: true },
  });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)] });
    return;
  }

  const rank = await PointService.getRank(team.id);
  const memberList = team.members.map((m) => `<@${m.discordId}> — ${m.mcUsername}`).join("\n") || "None";
  const isBanned = team.status === "BANNED";

  const embed = baseEmbed()
    .setColor(parseInt(team.color.replace("#", ""), 16))
    .setTitle(`🏆 ${team.name.toUpperCase()}${isBanned ? " 🚫 BANNED" : ""}`)
    .addFields(
      { name: "Leader", value: `<@${team.leaderDiscordId}>`, inline: true },
      { name: "Minecraft Username", value: team.leaderMcUsername, inline: true },
      { name: "Points", value: String(team.points), inline: true },
      { name: "Rank", value: rank === -1 ? "Not ranked (banned)" : `#${rank}`, inline: true },
      { name: "Members", value: memberList },
      { name: "Created", value: `<t:${Math.floor(team.createdAt.getTime() / 1000)}:D>` },
    );

  if (isBanned) {
    embed.addFields({
      name: "🚫 Ban Details",
      value: `Reason: ${team.bannedReason ?? "No reason given"}\nBy: ${team.bannedBy ? `<@${team.bannedBy}>` : "Unknown"}`,
    });
  }

  await interaction.reply({ embeds: [embed] });
}
