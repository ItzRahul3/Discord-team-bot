import { Guild } from "discord.js";
import { prisma, getGuildConfig } from "../database/client";
import { env } from "../config/env";

export class InviteService {
  static async createInvite(opts: {
    teamId: string;
    guildId: string;
    inviterDiscordId: string;
    inviteeDiscordId: string;
    mcUsername: string;
  }) {
    const config = await getGuildConfig();
    const expiryHours = config.inviteExpiryHours || env.INVITE_EXPIRY_HOURS || 24;
    const expiresAt = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    return prisma.teamInvite.create({
      data: {
        teamId: opts.teamId,
        guildId: opts.guildId,
        inviterDiscordId: opts.inviterDiscordId,
        inviteeDiscordId: opts.inviteeDiscordId,
        mcUsername: opts.mcUsername,
        expiresAt,
      },
    });
  }

  static async getPendingInviteForUser(discordId: string) {
    return prisma.teamInvite.findFirst({
      where: { inviteeDiscordId: discordId, status: "PENDING" },
      include: { team: true },
    });
  }

  /**
   * Accepts an invite atomically. Race-condition safe: TeamMember.discordId has a
   * unique DB constraint, so if two invites are accepted concurrently, the second
   * transaction fails on the unique violation and is reported cleanly instead of
   * silently double-joining the user.
   */
  static async acceptInvite(guild: Guild, inviteId: string) {
    return prisma.$transaction(async (tx) => {
      const invite = await tx.teamInvite.findUniqueOrThrow({ where: { id: inviteId }, include: { team: true } });

      if (invite.status !== "PENDING") {
        throw new Error("INVITE_NOT_PENDING");
      }
      if (invite.expiresAt < new Date()) {
        await tx.teamInvite.update({ where: { id: inviteId }, data: { status: "EXPIRED" } });
        throw new Error("INVITE_EXPIRED");
      }

      const existingMembership = await tx.teamMember.findUnique({ where: { discordId: invite.inviteeDiscordId } });
      if (existingMembership) {
        throw new Error("ALREADY_IN_TEAM");
      }

      // Unique constraint on discordId protects against concurrent accepts.
      await tx.teamMember.create({
        data: {
          teamId: invite.teamId,
          discordId: invite.inviteeDiscordId,
          mcUsername: invite.mcUsername,
          role: "MEMBER",
        },
      });

      await tx.teamInvite.update({
        where: { id: inviteId },
        data: { status: "ACCEPTED", respondedAt: new Date() },
      });

      // Invalidate any other pending invites this user has.
      await tx.teamInvite.updateMany({
        where: { inviteeDiscordId: invite.inviteeDiscordId, status: "PENDING", id: { not: inviteId } },
        data: { status: "CANCELLED" },
      });

      return invite;
    });
  }

  static async declineInvite(inviteId: string) {
    return prisma.teamInvite.update({
      where: { id: inviteId },
      data: { status: "DECLINED", respondedAt: new Date() },
    });
  }

  static async expireStaleInvites() {
    return prisma.teamInvite.updateMany({
      where: { status: "PENDING", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED" },
    });
  }
}
