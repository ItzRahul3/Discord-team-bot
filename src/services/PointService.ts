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

      const updated = await tx.team.update({ where: { id: teamId }, data: { points: newPoints } });

      await tx.pointLog.create({
        data: { teamId, adminId, action, amount, oldPoints, newPoints, reason },
      });

      return updated;
    });
  }

  static async getLeaderboard() {
    return prisma.team.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ points: "desc" }, { createdAt: "asc" }], // tie-break: earlier created team ranks higher
      include: { _count: { select: { members: true } } },
    });
  }

  static async getRank(teamId: string): Promise<number> {
    const board = await this.getLeaderboard();
    const idx = board.findIndex((t) => t.id === teamId);
    return idx === -1 ? -1 : idx + 1;
  }
}
