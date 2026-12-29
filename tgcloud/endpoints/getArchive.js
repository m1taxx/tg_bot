import { db } from 'sdk';
import { and, desc, eq, sql } from 'sdk/db';
import { messages, vipChats } from '../schema.js';
import { getUserById, isProActive } from '../lib/db_helpers.js';

/**
 * Returns the authenticated user's isolated message archive for the Mini App.
 * Enforces the hard paywall: expired/free users see teaser metadata only (locked: true, empty text).
 * Called via: Telegram.WebApp.Serverless.call('getArchive', { filter, query, limit })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) return { items: [], total: 0, vipChatIds: [], locked: true };

  const filter = input?.filter || 'all'; // 'all' | 'deleted' | 'edited' | 'media'
  const query = String(input?.query || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(10, Number(input?.limit) || 50));

  const user = await getUserById(userId);
  const hasPro = isProActive(user);
  const showSelf = user?.notifySelfDeleted === 1;

  const conditions = [eq(messages.ownerUserId, userId)];
  if (filter === 'deleted') {
    conditions.push(eq(messages.isDeleted, 1));
  } else if (filter === 'edited') {
    conditions.push(sql`${messages.editedCount} > 0`);
  } else if (filter === 'media') {
    conditions.push(sql`${messages.mediaType} IS NOT NULL`);
  }

  // Cap SQL rows to avoid loading huge archives into memory
  const sqlLimit = query || !showSelf ? 300 : limit;

  const [rows, vips] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.timestamp))
      .limit(sqlLimit)
      .all(),
    db
      .select()
      .from(vipChats)
      .where(eq(vipChats.ownerUserId, userId))
      .all(),
  ]);

  const vipSet = new Set(vips.map((v) => v.chatId));

  const visibleRows = showSelf
    ? rows
    : rows.filter((r) => r.senderId === null || r.senderId === undefined || Number(r.senderId) !== Number(userId));

  let items = visibleRows.map((r) => ({
    id: r.id,
    chatId: r.chatId,
    messageId: r.messageId,
    senderId: r.senderId,
    senderName: r.senderName || 'User',
    text: hasPro ? (r.text || '') : '',
    previousText: hasPro ? (r.previousText || null) : null,
    mediaType: r.mediaType,
    timestamp: r.timestamp,
    deletedAt: r.deletedAt,
    isDeleted: Boolean(r.isDeleted),
    editedCount: r.editedCount || 0,
    isVip: vipSet.has(r.chatId),
    isOwn: r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId),
    locked: !hasPro,
    lifetimeSec: r.deletedAt && r.deletedAt >= r.timestamp ? r.deletedAt - r.timestamp : null,
  }));

  if (query) {
    items = items.filter(
      (i) =>
        (hasPro && i.text.toLowerCase().includes(query)) ||
        i.senderName.toLowerCase().includes(query) ||
        String(i.chatId).includes(query)
    );
  }

  return {
    items: items.slice(0, limit),
    total: items.length,
    vipChatIds: Array.from(vipSet),
    locked: !hasPro,
  };
}
