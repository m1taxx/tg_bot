import { db } from 'sdk';
import { and, eq, sql } from 'sdk/db';
import { messages, users } from '../schema.js';
import { RETENTION_DAYS_BY_PLAN } from '../lib/db_helpers.js';

/**
 * Scheduled daily cleanup task (configured in tgcloud.jsonc).
 * Removes old messages respecting each user's plan retention window
 * (default: free = 30 days, pro = 365 days).
 */
export default async function () {
  const now = Math.floor(Date.now() / 1000);
  const freeCutoff = now - RETENTION_DAYS_BY_PLAN.free * 86400;
  const proCutoff = now - RETENTION_DAYS_BY_PLAN.pro * 86400;

  // Delete expired messages for free-plan users
  const freeUsers = await db
    .select()
    .from(users)
    .where(eq(users.plan, 'free'))
    .all();

  for (const u of freeUsers) {
    await db
      .delete(messages)
      .where(
        and(
          eq(messages.ownerUserId, u.userId),
          sql`${messages.timestamp} < ${freeCutoff}`
        )
      )
      .run();
  }

  // Delete expired messages for pro-plan users
  const proUsers = await db
    .select()
    .from(users)
    .where(eq(users.plan, 'pro'))
    .all();

  for (const u of proUsers) {
    await db
      .delete(messages)
      .where(
        and(
          eq(messages.ownerUserId, u.userId),
          sql`${messages.timestamp} < ${proCutoff}`
        )
      )
      .run();
  }

  // Safety sweep for any orphaned rows older than free retention window
  const remainingUsers = new Set([...freeUsers, ...proUsers].map((u) => u.userId));
  const orphanCandidates = await db
    .select()
    .from(messages)
    .where(sql`${messages.timestamp} < ${freeCutoff}`)
    .all();

  for (const row of orphanCandidates) {
    if (!remainingUsers.has(row.ownerUserId)) {
      await db.delete(messages).where(eq(messages.id, row.id)).run();
    }
  }

  console.log('cleanup completed', {
    freeUsers: freeUsers.length,
    proUsers: proUsers.length,
    checkedOrphans: orphanCandidates.length,
    at: now,
  });
}
