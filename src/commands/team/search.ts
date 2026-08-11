import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";

export async function handleSearch(interaction: ChatInputCommandInteraction): Promise<void> {
  const query = interaction.options.getString("name", true).trim().toLowerCase();

  const teams = await prisma.team.findMany({
    where: { nameLower: { contains: query } },
    include: { _count: { select: { members: true } } },
    take: 10,
  });

  if (teams.length === 0) {
    await interaction.reply({ embeds: [errorEmbed("No Results", `No teams matching **${query}**.`)], ephemeral: true });
    return;
  }

  const embed = baseEmbed().setTitle(`🔍 Search Results for "${query}"`);
  teams.forEach((t) => {
    embed.addFields({ name: t.name, value: `Points: ${t.points} • Members: ${t._count.members}`, inline: true });
  });

  await interaction.reply({ embeds: [embed] });
}
