import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";
import { PointService } from "../../services/PointService";

export async function handleMe(interaction: ChatInputCommandInteraction): Promise<void> {
  const membership = await prisma.teamMember.findUnique({ where: { discordId: interaction.user.id }, include: { team: true } });

  if (!membership) {
    await interaction.reply({ embeds: [errorEmbed("No Team", "You are not currently a member of any team.")], ephemeral: true });
    return;
  }

  const memberCount = await prisma.teamMember.count({ where: { teamId: membership.teamId } });
  const rank = await PointService.getRank(membership.teamId);

  const embed = baseEmbed()
    .setTitle("👤 Your Team")
    .addFields(
      { name: "Team", value: membership.team.name, inline: true },
      { name: "Role", value: membership.role === "LEADER" ? "Leader" : "Member", inline: true },
      { name: "Minecraft Username", value: membership.mcUsername, inline: true },
      { name: "Points", value: String(membership.team.points), inline: true },
      { name: "Team Rank", value: `#${rank}`, inline: true },
      { name: "Members", value: String(memberCount), inline: true },
    );

  await interaction.reply({ embeds: [embed], ephemeral: true });
}
