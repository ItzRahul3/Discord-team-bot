/**
 * Shared ranking logic for the leaderboard: since the underlying query
 * (PointService.getLeaderboard) already fully tie-breaks equal-points teams by
 * pointsUpdatedAt then createdAt, the sort order is already a strict, unique
 * ordering — so rank is simply each team's 1-based position in that list.
 * No two teams ever share the same rank, and equal points never produces a tie.
 */

const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };
const NUMBER_EMOJIS: Record<number, string> = {
  4: "4️⃣",
  5: "5️⃣",
  6: "6️⃣",
  7: "7️⃣",
  8: "8️⃣",
  9: "9️⃣",
  10: "🔟",
};

/** Sequential 1-based rank for each team, in the order given (already sorted by getLeaderboard). */
export function computeRanks(teams: unknown[]): number[] {
  return teams.map((_, index) => index + 1);
}

/** "1st", "2nd", "3rd", "4th", "11th", "21st", etc. */
export function ordinal(rank: number): string {
  const mod100 = rank % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rank}th`;
  switch (rank % 10) {
    case 1:
      return `${rank}st`;
    case 2:
      return `${rank}nd`;
    case 3:
      return `${rank}rd`;
    default:
      return `${rank}th`;
  }
}

/** Medal for top 3, keycap-style number emoji for 4-10, plain "#N" fallback beyond that. */
export function rankEmoji(rank: number): string {
  return MEDALS[rank] ?? NUMBER_EMOJIS[rank] ?? `#${rank}`;
}
