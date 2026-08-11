import { ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../../database/client";
import { errorEmbed, successEmbed } from "../../utils/embeds";
import { isValidMinecraftUsername } from "../../utils/validation";
import { isAdmin } from "../../permissions/checks";

export async function handleUsername(interaction: ChatInputCommandInteraction): Promise<void> {
  const newUsername = interaction.options.getString("new_username", true).trim();
  const targetUser = interaction.options.getUser("user", false);

  if (!isValidMinecraftUsername(newUsername)) {
    await interaction.reply({
      embeds: [errorEmbed("Invalid Username", "Must be 3-16 characters: letters, numbers, underscores only.")],
      ephemeral: true,
    });
    return;
  }

  // Updating someone else's username is admin-only; updating your own is always allowed.
  let targetId = interaction.user.id;
  if (targetUser && targetUser.id !== interaction.user.id) {
    const member = await interaction.guild!.members.fetch(interaction.user.id);
    if (!(await isAdmin(member))) {
      await interaction.reply({ embeds: [errorEmbed("No Permission", "Only admins can update another member's Minecraft username.")], ephemeral: true });
      return;
    }
    targetId = targetUser.id;
  }

  const membership = await prisma.teamMember.findUnique({ where: { discordId: targetId }, include: { team: true } });
  if (!membership) {
    await interaction.reply({ embeds: [errorEmbed("No Team", "That user isn't in a team.")], ephemeral: true });
    return;
  }

  const updates: Promise<unknown>[] = [
    prisma.teamMember.update({ where: { discordId: targetId }, data: { mcUsername: newUsername } }),
  ];

  // Keep leader's mirrored username on the Team record in sync.
  if (membership.role === "LEADER") {
    updates.push(prisma.team.update({ where: { id: membership.teamId }, data: { leaderMcUsername: newUsername } }));
  }

  await Promise.all(updates);

  await interaction.reply({
    embeds: [successEmbed("Username Updated", `Minecraft username for <@${targetId}> is now **${newUsername}**.`)],
    ephemeral: true,
  });
}
