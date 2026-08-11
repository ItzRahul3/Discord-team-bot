import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";

export async function handleMembers(interaction: ChatInputCommandInteraction): Promise<void> {
  const teamName = interaction.options.getString("team", true);
  const team = await prisma.team.findUnique({
    where: { nameLower: teamName.toLowerCase() },
    include: { members: true },
  });

  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)] });
    return;
  }

  const leader = team.members.find((m) => m.role === "LEADER");
  const others = team.members.filter((m) => m.role === "MEMBER");

  const embed = baseEmbed().setTitle(`👥 ${team.name} Members`);
  if (leader) embed.addFields({ name: "👑 Leader", value: `<@${leader.discordId}> — ${leader.mcUsername}` });
  embed.addFields({
    name: "Members",
    value: others.length > 0 ? others.map((m) => `<@${m.discordId}> — ${m.mcUsername}`).join("\n") : "No other members yet.",
  });

  await interaction.reply({ embeds: [embed] });
}
