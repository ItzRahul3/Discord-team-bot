import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { AuditLogService } from "../../services/AuditLogService";

export async function handleTransfer(interaction: ChatInputCommandInteraction): Promise<void> {
  const newLeaderUser = interaction.options.getUser("user", true);

  const currentMembership = await prisma.teamMember.findUnique({ where: { discordId: interaction.user.id }, include: { team: true } });
  if (!currentMembership || currentMembership.role !== "LEADER") {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only the current team leader can transfer leadership.")], ephemeral: true });
    return;
  }

  const targetMembership = await prisma.teamMember.findUnique({ where: { discordId: newLeaderUser.id } });
  if (!targetMembership || targetMembership.teamId !== currentMembership.teamId) {
    await interaction.reply({ embeds: [errorEmbed("Invalid Target", "That user must already be a member of your team.")], ephemeral: true });
    return;
  }

  await prisma.$transaction([
    prisma.teamMember.update({ where: { discordId: interaction.user.id }, data: { role: "MEMBER" } }),
    prisma.teamMember.update({ where: { discordId: newLeaderUser.id }, data: { role: "LEADER" } }),
    prisma.team.update({
      where: { id: currentMembership.teamId },
      data: { leaderDiscordId: newLeaderUser.id, leaderMcUsername: targetMembership.mcUsername },
    }),
  ]);

  await interaction.reply({
    embeds: [successEmbed("Leadership Transferred", `<@${newLeaderUser.id}> is now the leader of **${currentMembership.team.name}**.`)],
  });

  await AuditLogService.log(
    interaction.guild!,
    AuditLogService.leadershipTransferred(currentMembership.team.name, `<@${interaction.user.id}>`, `<@${newLeaderUser.id}>`),
  );
}
