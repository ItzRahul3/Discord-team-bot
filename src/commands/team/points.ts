import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isAdmin } from "../../permissions/checks";
import { PointService, PointAction } from "../../services/PointService";
import { AuditLogService } from "../../services/AuditLogService";
import { LeaderboardService } from "../../services/LeaderboardService";
import { logger } from "../../utils/logger";

async function run(interaction: ChatInputCommandInteraction, action: PointAction): Promise<void> {
  const member = await interaction.guild!.members.fetch(interaction.user.id);
  if (!(await isAdmin(member))) {
    await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can modify team points.")], ephemeral: true });
    return;
  }

  const teamName = interaction.options.getString("team", true);
  const amount = interaction.options.getInteger("amount", true);
  const reason = interaction.options.getString("reason", true);

  const team = await prisma.team.findUnique({ where: { nameLower: teamName.toLowerCase() } });
  if (!team) {
    await interaction.reply({ embeds: [errorEmbed("Team Not Found", `No team named **${teamName}**.`)], ephemeral: true });
    return;
  }

  try {
    const updated = await PointService.updatePoints({ teamId: team.id, adminId: interaction.user.id, action, amount, reason });
    const actionLabel = action === "ADD" ? `+${amount}` : action === "REMOVE" ? `-${amount}` : `Set to ${amount}`;

    await interaction.reply({
      embeds: [successEmbed("Points Updated", `**${team.name}** now has **${updated.points}** points.`)],
    });

    // Fire-and-forget: keep the auto leaderboard channel in sync without blocking the reply.
    LeaderboardService.refresh(interaction.guild!).catch((err) => logger.error("Leaderboard refresh failed after points update", { err }));

    await AuditLogService.log(
      interaction.guild!,
      AuditLogService.pointsUpdated({
        teamName: team.name,
        adminTag: `<@${interaction.user.id}>`,
        action: actionLabel,
        oldPoints: team.points,
        newPoints: updated.points,
        reason,
      }),
    );
  } catch (err: any) {
    const message = String(err?.message ?? err);
    if (message.startsWith("INSUFFICIENT_POINTS")) {
      const current = message.split(":")[1];
      await interaction.reply({
        embeds: [errorEmbed("Cannot Remove Points", `Cannot remove ${amount} points.\nCurrent points: ${current}`)],
        ephemeral: true,
      });
      return;
    }
    throw err;
  }
}

export const handlePointsAdd = (i: ChatInputCommandInteraction) => run(i, "ADD");
export const handlePointsRemove = (i: ChatInputCommandInteraction) => run(i, "REMOVE");
export const handlePointsSet = (i: ChatInputCommandInteraction) => run(i, "SET");
