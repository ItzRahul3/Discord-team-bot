import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction } from "discord.js";
import { PointService } from "../../services/PointService";
import { baseEmbed, errorEmbed } from "../../utils/embeds";
import { computeRanks, ordinal, rankEmoji } from "../../utils/ranking";

const PAGE_SIZE = 10;

function buildPageEmbed(
  teams: Awaited<ReturnType<typeof PointService.getLeaderboard>>,
  ranks: number[],
  page: number,
  totalPages: number,
) {
  const embed = baseEmbed().setTitle("🏆 Team Leaderboard");
  const start = page * PAGE_SIZE;
  const slice = teams.slice(start, start + PAGE_SIZE);

  slice.forEach((team, i) => {
    const rank = ranks[start + i];
    const pointsLabel = team.points === 1 ? "Point" : "Points";
    embed.addFields({ name: `${rankEmoji(rank)} ${ordinal(rank)} — ${team.name}`, value: `${team.points} ${pointsLabel}`, inline: false });
  });

  if (totalPages > 1) embed.setFooter({ text: `Page ${page + 1}/${totalPages}` });
  return embed;
}

export async function handleLeaderboard(interaction: ChatInputCommandInteraction): Promise<void> {
  const teams = await PointService.getLeaderboard();
  if (teams.length === 0) {
    await interaction.reply({ embeds: [errorEmbed("No Teams Yet", "No teams have been created.")] });
    return;
  }

  // Same tie-aware "1224" ranking used by the auto-updating leaderboard channel embed.
  const ranks = computeRanks(teams);

  const totalPages = Math.max(1, Math.ceil(teams.length / PAGE_SIZE));
  let page = 0;

  const buildRow = () =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("lb_prev").setLabel("◀️ Previous").setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId("lb_next").setLabel("▶️ Next").setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages - 1),
    );

  const message = await interaction.reply({
    embeds: [buildPageEmbed(teams, ranks, page, totalPages)],
    components: totalPages > 1 ? [buildRow()] : [],
    fetchReply: true,
  });

  if (totalPages <= 1) return;

  const collector = message.createMessageComponentCollector({ time: 120_000 });
  collector.on("collect", async (btn) => {
    if (btn.user.id !== interaction.user.id) {
      await btn.reply({ content: "This isn't your leaderboard view.", ephemeral: true });
      return;
    }
    if (btn.customId === "lb_prev") page = Math.max(0, page - 1);
    if (btn.customId === "lb_next") page = Math.min(totalPages - 1, page + 1);
    await btn.update({ embeds: [buildPageEmbed(teams, ranks, page, totalPages)], components: [buildRow()] });
  });

  collector.on("end", async () => {
    await interaction.editReply({ components: [] }).catch(() => null);
  });
}
