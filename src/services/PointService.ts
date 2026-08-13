import { prisma } from "../database/client";

export type PointAction = "ADD" | "REMOVE" | "SET";

export class PointService {
  static async updatePoints(opts: { teamId: string; adminId: string; action: PointAction; amount: number; reason: string }) {
    const { teamId, adminId, action, amount, reason } = opts;

    return prisma.$transaction(async (tx) => {
      const team = await tx.team.findUniqueOrThrow({ where: { id: teamId } });
      const oldPoints = team.points;
      let newPoints: number;

      if (action === "ADD") newPoints = oldPoints + amount;
      else if (action === "REMOVE") newPoints = oldPoints - amount;
      else newPoints = amount;

      if (newPoints < 0) {
        throw new Error(`INSUFFICIENT_POINTS:${oldPoints}`);
      }

      const updated = await tx.team.update({ where: { id: teamId }, data: { points: newPoints, pointsUpdatedAt: new Date() } });

      await tx.pointLog.create({
        data: { teamId, adminId, action, amount, oldPoints, newPoints, reason },
      });

      return updated;
    });
  }

  static async getLeaderboard() {
    return prisma.team.findMany({
      where: { status: "ACTIVE" },
      // Tie-break on equal points: whichever team's points last changed earlier
      // (pointsUpdatedAt asc) ranks first — i.e. "reached this total first" wins
      // the tie. Brand-new teams that never had a point change share
      // pointsUpdatedAt === createdAt, so createdAt asc as the final tiebreak
      // naturally covers "everyone at 0 — earlier-created team ranks first"
      // without needing a special case. Deliberately NOT using the generic
      // `updatedAt` field here — that also bumps on rename/color-change, which
      // would incorrectly reshuffle tied teams that never actually changed points.
      orderBy: [{ points: "desc" }, { pointsUpdatedAt: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { members: true } } },
    });
  }

  static async getRank(teamId: string): Promise<number> {
    const board = await this.getLeaderboard();
    const idx = board.findIndex((t) => t.id === teamId);
    return idx === -1 ? -1 : idx + 1;
  }
}
