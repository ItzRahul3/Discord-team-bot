import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";

export async function handleLeave(interaction: ChatInputCommandInteraction): Promise<void> {
  const membership = await prisma.teamMember.findUnique({ where: { discordId: interaction.user.id }, include: { team: true } });

  if (!membership) {
    await interaction.reply({ embeds: [errorEmbed("No Team", "You're not currently in a team.")], ephemeral: true });
    return;
  }

  if (membership.role === "LEADER") {
    await interaction.reply({
      embeds: [errorEmbed("Leaders Can't Leave", "Team leaders cannot leave their team. Transfer leadership first with `/team transfer`.")],
      ephemeral: true,
    });
    return;
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`team_leave_confirm_${membership.teamId}`).setLabel("Yes, Leave").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("team_leave_cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
  );

  await interaction.reply({
    embeds: [baseEmbed().setDescription(`⚠️ Are you sure you want to leave **${membership.team.name}**?`)],
    components: [row],
    ephemeral: true,
  });
}
