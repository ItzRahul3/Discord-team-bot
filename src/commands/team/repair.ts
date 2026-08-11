import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { TeamService } from "../../services/TeamService";

export async function handleRepair(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can repair teams.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }

  await interaction.deferReply();
  const updates = await TeamService.repairTeam(interaction.guild!, team.id);
  const changed = Object.keys(updates);

  await interaction.editReply({
    embeds: [
      successEmbed(
        "Repair Complete",
        changed.length > 0 ? `Recreated: ${changed.join(", ")}` : "Everything was already intact — nothing to repair.",
      ),
    ],
  });
}
