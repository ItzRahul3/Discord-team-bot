import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChatInputCommandInteraction } from "discord.js";
import { PointService } from "../../services/PointService";
import { baseEmbed, errorEmbed } from "../../utils/embeds";

const PAGE_SIZE = 10;
const MEDALS = ["🥇", "🥈", "🥉"];

function buildPageEmbed(teams: Awaited<ReturnType<typeof PointService.getLeaderboard>>, page: number, totalPages: number) {
  const embed = baseEmbed().setTitle("🏆 Team Leaderboard");
  const slice = teams.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  slice.forEach((team, i) => {
    const rank = page * PAGE_SIZE + i;
    const label = MEDALS[rank] ?? `${rank + 1}️⃣`;
    embed.addFields({ name: `${label} ${team.name}`, value: `${team.points} Points`, inline: false });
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

  const totalPages = Math.max(1, Math.ceil(teams.length / PAGE_SIZE));
  let page = 0;

  const buildRow = () =>
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("lb_prev").setLabel("◀️ Previous").setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
      new ButtonBuilder().setCustomId("lb_next").setLabel("▶️ Next").setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages - 1),
    );

  const message = await interaction.reply({
    embeds: [buildPageEmbed(teams, page, totalPages)],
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
    await btn.update({ embeds: [buildPageEmbed(teams, page, totalPages)], components: [buildRow()] });
  });

  collector.on("end", async () => {
    await interaction.editReply({ components: [] }).catch(() => null);
  });
}
