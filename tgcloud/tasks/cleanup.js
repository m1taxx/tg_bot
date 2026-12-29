import { api, db } from 'sdk';
import { and, eq, sql } from 'sdk/db';
import { messages, users } from '../schema.js';
import { RETENTION_DAYS_BY_PLAN, isProActive } from '../lib/db_helpers.js';

/**
 * Scheduled daily cleanup task (configured in tgcloud.jsonc).
 * Removes old messages respecting each user's active plan retention window
 * (default: free/expired = 30 days, active pro = 365 days).
 */
export default async function () {
  const now = Math.floor(Date.now() / 1000);
  const freeCutoff = now - RETENTION_DAYS_BY_PLAN.free * 86400;
  const proCutoff = now - RETENTION_DAYS_BY_PLAN.pro * 86400;

  const allUsers = await db.select().from(users).all();
  const activeProIds = new Set();
  const remainingUserIds = new Set();

  for (const u of allUsers) {
    remainingUserIds.add(u.userId);
    const activePro = isProActive(u);
    if (activePro) activeProIds.add(u.userId);

    const cutoff = activePro ? proCutoff : freeCutoff;

    // Delete any saved local media files for expired rows (best-effort)
    if (typeof api.__deleteMediaFile === 'function') {
      const expiring = await db
        .select()
        .from(messages)
        .where(
          and(
            eq(messages.ownerUserId, u.userId),
            sql`${messages.timestamp} < ${cutoff}`,
            sql`${messages.localMediaPath} IS NOT NULL`
          )
        )
        .all();
      for (const row of expiring) {
        api.__deleteMediaFile(row.localMediaPath);
      }
    }

    await db
      .delete(messages)
      .where(
        and(
          eq(messages.ownerUserId, u.userId),
          sql`${messages.timestamp} < ${cutoff}`
        )
      )
      .run();
  }

  // Safety sweep for any orphaned rows older than free retention window
  const orphanCandidates = await db
    .select()
    .from(messages)
    .where(sql`${messages.timestamp} < ${freeCutoff}`)
    .all();

  for (const row of orphanCandidates) {
    if (!remainingUserIds.has(row.ownerUserId)) {
      if (row.localMediaPath && typeof api.__deleteMediaFile === 'function') {
        api.__deleteMediaFile(row.localMediaPath);
      }
      await db.delete(messages).where(eq(messages.id, row.id)).run();
    }
  }

  console.log('cleanup completed', {
    totalUsers: allUsers.length,
    activeProUsers: activeProIds.size,
    checkedOrphans: orphanCandidates.length,
    at: now,
  });
}
