import { db } from 'sdk';
import { and, desc, eq, sql } from 'sdk/db';
import { messages, vipChats } from '../schema.js';

/**
 * Returns the authenticated user's isolated message archive for the Mini App.
 * Called from Mini App via: Telegram.WebApp.Serverless.call('getArchive', { filter, query, limit })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) return { items: [], vips: [] };

  const filter = input?.filter || 'all'; // 'all' | 'deleted' | 'edited' | 'media'
  const query = String(input?.query || '').trim().toLowerCase();
  const limit = Math.min(100, Math.max(10, Number(input?.limit) || 50));

  const conditions = [eq(messages.ownerUserId, userId)];
  if (filter === 'deleted') {
    conditions.push(eq(messages.isDeleted, 1));
  } else if (filter === 'edited') {
    conditions.push(sql`${messages.editedCount} > 0`);
  } else if (filter === 'media') {
    conditions.push(sql`${messages.mediaType} IS NOT NULL`);
  }

  const [rows, vips] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.timestamp))
      .all(),
    db
      .select()
      .from(vipChats)
      .where(eq(vipChats.ownerUserId, userId))
      .all(),
  ]);

  const vipSet = new Set(vips.map((v) => v.chatId));

  let items = rows.map((r) => ({
    id: r.id,
    chatId: r.chatId,
    messageId: r.messageId,
    senderId: r.senderId,
    senderName: r.senderName || 'User',
    text: r.text || '',
    mediaType: r.mediaType,
    timestamp: r.timestamp,
    deletedAt: r.deletedAt,
    isDeleted: Boolean(r.isDeleted),
    editedCount: r.editedCount || 0,
    isVip: vipSet.has(r.chatId),
    lifetimeSec: r.deletedAt && r.deletedAt >= r.timestamp ? r.deletedAt - r.timestamp : null,
  }));

  if (query) {
    items = items.filter(
      (i) =>
        i.text.toLowerCase().includes(query) ||
        i.senderName.toLowerCase().includes(query) ||
        String(i.chatId).includes(query)
    );
  }

  return {
    items: items.slice(0, limit),
    total: items.length,
    vipChatIds: Array.from(vipSet),
  };
}
