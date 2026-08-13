import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { resolveColor } from "../../utils/validation";
import { TeamService } from "../../services/TeamService";

export async function handleColor(interaction: ChatInputCommandInteraction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can change team colors.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const colorInput = interaction.options.getString("color", true).trim();

  const color = resolveColor(colorInput);
  if (!color) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Color", "Use a HEX color like `#00FF00`, or a common color name like `red`, `blue`, `teal`.")],
      ephemeral: true,
    });
    return;
  }

  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }

  await interaction.deferReply();
  await TeamService.changeColor(interaction.guild!, team.id, color);
  await interaction.editReply({ embeds: [successEmbed("Color Updated", `**${team.name}**'s color is now **${color}**.`)] });
}
