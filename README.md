# Yakuza Teams

Discord bot for managing Minecraft server teams — ticket-gated team creation, auto role/category/channel provisioning, invites, points, leaderboard, and full admin tooling.

Built with **Node.js + TypeScript + discord.js v14 + Prisma (SQLite by default)**.

---

## 1. Requirements

- Node.js **18.17+** (LTS 20 recommended)
- npm 9+
- A Discord Application + Bot Token ([Discord Developer Portal](https://discord.com/developers/applications))
- SQLite (bundled, zero setup) — or swap to PostgreSQL for larger servers (see §7)

---

## 2. Installation

```bash
git clone <your-repo-url> yakuza-teams
cd yakuza-teams
npm install
cp .env.example .env
```

Fill in `.env` (see §3), then:

```bash
npm run prisma:migrate:dev   # creates the SQLite DB + tables (dev)
npm run build
npm run deploy-commands       # registers slash commands to your guild
npm start
```

For active development with hot reload:

```bash
npm run dev
```

---

## 3. Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DISCORD_TOKEN` | ✅ | Bot token from the Developer Portal → Bot tab. **Never commit this.** |
| `CLIENT_ID` | ✅ | Application ID (General Information tab). |
| `GUILD_ID` | ✅ | The server (guild) ID where slash commands are registered. This bot is designed for **single-guild** use — see §11 for multi-guild notes. |
| `DATABASE_URL` | ✅ | `file:./dev.db` for SQLite, or a `postgresql://...` URL. |
| `ADMIN_ROLE_ID` | optional | Fallback admin role. Can also be set live via `/setup roles`. |
| `SUPER_ADMIN_ROLE_ID` | optional | Fallback super-admin role. |
| `TEAM_LOG_CHANNEL_ID` | optional | Fallback audit-log channel. Can also be set via `/setup logs`. |
| `TICKET_CATEGORY_ID` | optional | Fallback category for new ticket channels. Can also be set via `/setup ticket`. |
| `MAX_TEAM_MEMBERS` | optional | Currently informational; enforce in `InviteService` if you want a hard cap (see §9). |
| `INVITE_EXPIRY_HOURS` | optional | Default `24`. Also overridable per-guild via DB (`GuildConfig.inviteExpiryHours`, currently set to the same default — extend `/setup` if you want it configurable live). |

**DB config beats `.env` fallback.** Anything set through `/setup` is stored in the `GuildConfig` table and takes priority over the `.env` values, so you can reconfigure without restarting the bot.

---

## 4. Discord Developer Portal Setup

1. Create an application → **Bot** tab → **Reset Token**, copy it into `DISCORD_TOKEN`.
2. Under **Privileged Gateway Intents**, enable **Server Members Intent** (required to fetch members and assign roles).
3. Under **OAuth2 → URL Generator**:
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions (see §8 for the full list): `Manage Roles`, `Manage Channels`, `View Channels`, `Send Messages`, `Send Messages in Threads`, `Embed Links`, `Read Message History`, `Manage Messages`, `Connect`, `Speak`
4. Open the generated URL, invite the bot to your server.

---

## 5. Bot Role Hierarchy (important!)

Discord only lets a bot manage roles **below its own role** in the role list. After inviting the bot:

1. Go to **Server Settings → Roles**.
2. Drag the bot's role **above** where team roles will be created (ideally near the top, below your own Admin/Owner roles).

If you skip this, team role creation/color changes will silently fail with a `Missing Permissions` error from Discord's API.

---

## 6. First-Time Guild Setup

Run these once, in order, as a server admin:

```text
/setup roles admin_role:@Admin super_admin_role:@Owner
/setup logs channel:#team-logs
/setup ticket panel_channel:#create-a-team ticket_category:TEAM REQUESTS
/setup leaderboard channel:#leaderboard
/setup check
```

`/setup check` confirms the bot has all required Discord permissions in the server.

This posts the **🎫 Create Team Request** panel in the channel you chose. From here, the whole flow is self-serve for players.

`/setup leaderboard` posts a single auto-updating **🏆 Team Leaderboard** embed in the channel you choose (see §9a) and keeps it current from then on — no need to re-run any command.

---

## 7. Database

Default is SQLite (`prisma/dev.db`) — good for small-to-medium servers, zero external dependencies.

**To scale to PostgreSQL:**

1. In `prisma/schema.prisma`, change:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
2. Set `DATABASE_URL=postgresql://user:pass@host:5432/dbname` in `.env`.
3. Run `npm run prisma:migrate:dev` again to regenerate migrations for Postgres.

The schema itself doesn't change — Prisma abstracts the SQL dialect.

---

## 8. Required Discord Permissions

```text
Manage Roles
Manage Channels
View Channels
Send Messages
Send Messages in Threads
Embed Links
Read Message History
Manage Messages
Connect
Speak
```

`/setup check` verifies these live and tells you what's missing.

---

## 9. Commands

### Player commands
| Command | Description |
|---|---|
| `/ticket create` | Opens a team-creation request ticket (also reachable via the panel button). |
| `/ticket close` | Closes the current ticket channel (usable inside a ticket). |
| `/team create name:… color:#RRGGBB minecraft_username:…` | Creates a team — **requires approved ticket permission.** Auto-creates role, category, text + voice channel. |
| `/team info [team]` | All teams summary, or one team's detail if `team` is given. |
| `/team members team:…` | Lists a team's leader + members. |
| `/team invite user:@… minecraft_username:…` | DMs an invite with Accept/Decline buttons. Leader or any member can invite. |
| `/team leave` | Leave your team (leaders must `/team transfer` first). |
| `/team transfer user:@…` | Leader hands leadership to an existing team member. |
| `/team me` | Your own team status. |
| `/team leaderboard` | Paginated points leaderboard. |
| `/team search name:…` | Case-insensitive partial-name search. |
| `/team username new_username:…` | Update your own Minecraft username. |

### Admin commands
| Command | Description |
|---|---|
| `/team points add \| remove \| set` | Modify a team's points (logged to audit channel). Points never go below 0. Auto-refreshes the leaderboard channel. |
| `/team delete team:…` | Deletes team + all its Discord resources, with a confirm button. Auto-refreshes the leaderboard channel. |
| `/team ban team:… reason:…` | Locks the team's text/voice channels (no send/connect/speak for their role) and pulls them off the leaderboard. Reversible. |
| `/team unban team:…` | Restores channel access and puts the team back on the leaderboard. |
| `/team rename team:… new_name:…` | Renames team, role, category, and both channels. Auto-refreshes the leaderboard channel. |
| `/team color team:… color:…` | Updates the team role's color. Accepts HEX (`#00FF00`) **or** a common color name (`red`, `sky blue`, `teal`, …). |
| `/team repair team:…` | Recreates any manually-deleted role/category/channels and re-syncs the DB. |
| `/team username new_username:… user:@…` | Update another member's Minecraft username. |
| `/setup roles \| logs \| ticket \| leaderboard \| leaderboard-off \| check` | Server configuration (see §6, §9a). |

Admin-gated commands check `Administrator` permission **or** the configured admin/super-admin role — enforced server-side in every handler, never just hidden in the UI (see §12).

---

## 9a. Auto-Updating Team Leaderboard

`/setup leaderboard channel:#your-channel` turns on a single self-maintaining leaderboard message:

- **One message, always edited in place.** The bot never spams a new message per update — it edits the same embed. If that message is deleted manually, the next refresh (any point change, or the next bot restart) recreates it automatically.
- **Top 10 teams, highest points first.** Fewer than 10 teams? Only the teams that exist are shown.
- **Consistent tie handling.** Teams tied on points share the same rank (competition/"1224" ranking — e.g. two teams tied for 1st means the next team is 3rd, not 2nd). `/team leaderboard` uses the exact same ranking logic (`src/utils/ranking.ts`), so ranks never disagree between the two surfaces.
- **Automatic refresh, no spam.** Every point add/remove/set, team creation, deletion, and rename triggers a refresh after the database write succeeds. Rapid-fire changes are coalesced (`src/services/LeaderboardService.ts`) so a burst of updates only produces one Discord API edit at a time instead of one per change.
- **Survives restarts.** The leaderboard channel ID and message ID are stored on `GuildConfig` (`leaderboardChannelId` / `leaderboardMessageId`), and the bot re-syncs the message once on startup.
- **Safe by default.** No leaderboard channel configured → nothing is posted. Deleted channel, deleted message, or missing permissions are all caught and logged rather than crashing a command.
- **Turn it off** with `/setup leaderboard-off` — this stops maintaining the message but doesn't delete the old one.

## 9b. Ticket → Automatic Team Creation

`/ticket create` (or the panel button) now asks for **both** a desired team name and the player's Minecraft username. When an admin clicks **Approve** on the ticket:

- If the name is still free and the requester isn't already leading/in a team, the bot **immediately creates the team**: role, category, text channel, and voice channel — same as `/team create` — and assigns the role to the requester as leader. A random starter color is picked automatically; change it anytime with `/team color`.
- If something's blocking automatic creation (name taken in the meantime, requester already in a team, or a Discord API error), the ticket falls back to the old behavior: the requester is granted permission to run `/team create` manually, and the admin is told exactly why.

## 10. Ticket → Team Creation Flow

```
Player clicks "🎫 Create Team Request" (or /ticket create)
   → Modal asks for Minecraft username
   → Private ticket channel created (requester + admins only)
   → Admin clicks Approve / Reject
   → Approve grants a one-time TeamCreatePermission row
   → Player runs /team create — permission is consumed on success
```

A player can only have **one open ticket** and **one unused permission grant** at a time.

---

## 11. Design Decisions (for ambiguous requirements)

The original spec left several things open-ended. Choices made, documented here per the brief:

- **Single-guild architecture.** `GUILD_ID` is fixed at deploy time and `client.guilds.cache.first()` is used in the button handler for DM-based invite accept/decline (a DM interaction has no `interaction.guild`). If you need multi-guild support, store the target guild ID on the `TeamInvite` row and look it up instead of using `.first()`.
- **One team per user, enforced at the DB level**, not just in application logic: `Team.leaderDiscordId` and `TeamMember.discordId` both carry a `@unique` constraint. This means even a race condition (e.g. two `/team create` calls landing at the same instant) fails safely on the DB constraint rather than creating duplicate state.
- **Invite race conditions**: `InviteService.acceptInvite` runs inside a Prisma transaction, and the final safety net is the unique constraint on `TeamMember.discordId` — if two accepts somehow interleave, the second one fails cleanly instead of double-joining a user.
- **Points floor at 0** — removing more points than a team has returns an error instead of going negative, per spec §17.
- **Leaderboard tie-break**: equal points ranks by team creation date (earlier team ranks higher). Not specified in the brief; change the `orderBy` in `PointService.getLeaderboard` if you'd rather tie-break alphabetically.
- **`/team username`** was implied by spec §35 but not listed in the §42 command list — implemented as: self-service for your own username, admin-only for updating someone else's.
- **Minecraft API username verification** (spec §6, listed as optional/"could be added") was **not** implemented — it requires an external HTTP call to Mojang's API at command time, which adds a failure point for a cosmetic-only field. The DB stores a Mojang-format-validated (regex) username as given. If you want live verification, add a `MojangService.verifyUsername()` call in `commands/team/create.ts` and `invite.ts` before validation passes.
- **Rate limiting on ticket creation**: enforced as "1 open ticket per user" via a DB check, not a sliding-window rate limiter. Add a proper limiter (e.g. per-user cooldown table) if spam becomes an issue.

---

## 12. Security Model

- Every admin-gated command re-checks permissions **server-side** in its handler (`isAdmin()` / `isSuperAdmin()`), not just by hiding buttons.
- Ticket channels are permission-scoped to requester + bot + admin role only.
- Team channels deny `@everyone` and only allow the team's own role (+ admin role) — enforced via Discord permission overwrites, applied at creation and reapplied on `/team repair`.
- Point modification, team deletion, and role/channel management are all admin-only, checked independently of any UI state.
- Database uniqueness constraints back up every "only one X" rule (one team per leader, one team membership per user) so the rule holds even under concurrent requests, not just in the happy path.

---

## 13. Bot Restart Safety

Nothing is held in memory. On restart:

- Teams, roles, channels, points, and membership are all read fresh from the database.
- Pending invites are still valid (expiry is checked against `expiresAt` on each interaction, not a timer).
- Buttons use static `customId` patterns (e.g. `invite_accept_<id>`) so they keep working after a restart — discord.js doesn't need an in-memory collector for these.
- If Discord resources are deleted manually outside the bot, `/team repair` re-syncs them.
- The leaderboard channel/message IDs live on `GuildConfig`, and the bot resyncs the leaderboard message once on every startup, recreating it if it was deleted while offline.

---

## 14. Deployment

### VPS + PM2 (recommended for most self-hosted setups)

```bash
npm install -g pm2
npm run build
npx prisma migrate deploy
pm2 start ecosystem.config.js
pm2 save
pm2 startup   # follow the printed instructions to survive reboots
```

### Docker

```bash
docker compose up -d --build
```

`docker-compose.yml` mounts `./data` to persist the SQLite file across container rebuilds. Set your `.env` alongside `docker-compose.yml` — it's loaded via `env_file`.

### Railway / Render

1. Push this repo to GitHub.
2. New project → deploy from repo.
3. Set the environment variables from §3 in the platform's dashboard.
4. Build command: `npm run build`
5. Start command: `npx prisma migrate deploy && npm start`
6. If using their persistent disk feature, mount it to `/app/prisma` so the SQLite file survives redeploys — or just switch to their managed Postgres addon (see §7).

---

## 15. Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing required env var` on boot | You didn't fill in `.env` — copy from `.env.example`. |
| Slash commands don't show up in Discord | Run `npm run deploy-commands`. Guild commands can take up to an hour... actually usually instant, but client-side cache can lag — try restarting Discord. |
| `Missing Permissions` when creating a team | Move the bot's role above where team roles should sit (§5). |
| Bot can't DM a user for invites | User has DMs disabled for the server — the command tells them this; ask them to enable "Allow DMs from server members." |
| `/team repair` says nothing to repair but channels are visibly gone | Discord API cache lag — wait a few seconds and retry, or restart the bot. |
| SQLite "database is locked" under load | You're outgrowing SQLite — migrate to Postgres (§7). |

---

## 16. Roadmap Hooks (spec §47 — not built, but the architecture supports adding)

The `services/` layer is intentionally isolated from Discord.js specifics where possible, so these slot in without a rewrite:

- Team wars / events — new `TeamEvent` Prisma model + a `services/EventService.ts`
- Team bank / shop — extend `PointService` with a `TeamTransaction` ledger
- Minecraft server integration (RCON / whitelist sync) — new `services/MinecraftService.ts`, called from `create.ts` / `invite.ts` accept flow
- Team achievements/stats — derive from existing `PointLog` + `TeamMember.joinedAt` history, no schema change needed

---

## License

MIT — do whatever you want with it.
