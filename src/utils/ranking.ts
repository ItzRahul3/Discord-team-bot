/**
 * Shared "competition ranking" (1224) logic: teams tied on points share the same
 * rank, and the next distinct rank skips ahead to reflect how many teams are
 * ahead of it (e.g. two teams tied for 1st -> next team is 3rd, not 2nd).
 *
 * This is used by BOTH the auto-updating leaderboard embed and the /team
 * leaderboard command so ranking is always displayed consistently.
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

/**
 * Computes a competition rank (1224 style) for a list already sorted by
 * points descending (ties broken however the caller likes, e.g. createdAt).
 * Returns an array of ranks parallel to the input array.
 */
export function computeRanks(teams: { points: number }[]): number[] {
  const ranks: number[] = [];
  let currentRank = 0;
  let prevPoints: number | null = null;

  teams.forEach((team, index) => {
    if (prevPoints === null || team.points !== prevPoints) {
      currentRank = index + 1;
    }
    ranks.push(currentRank);
    prevPoints = team.points;
  });

  return ranks;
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
