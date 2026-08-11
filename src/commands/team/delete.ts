import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { baseEmbed, errorEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";

export async function handleDelete(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can delete teams.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() }, include: { _count: { select: { members: true } } } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`team_delete_confirm_${team.id}`).setLabel("Delete Team").setEmoji("🗑️").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("team_delete_cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
  );

  await interaction.reply({
    embeds: [
      baseEmbed()
        .setTitle("⚠️ DELETE TEAM")
        .addFields({ name: "Team", value: team.name, inline: true }, { name: "Members", value: String(team._count.members), inline: true }, { name: "Points", value: String(team.points), inline: true })
        .setDescription("This action will delete the team role, category, channels, and all data. This cannot be undone."),
    ],
    components: [row],
    ephemeral: true,
  });
}
