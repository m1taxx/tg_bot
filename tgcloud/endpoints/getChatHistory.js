import { db } from 'sdk';
import { and, desc, eq, sql } from 'sdk/db';
import { messages, vipChats } from '../schema.js';
import { getUserById, isProActive } from '../lib/db_helpers.js';

const DISK_MEDIA_TYPES = new Set(['photo', 'voice', 'video_note', 'sticker']);

/**
 * Returns all captured events (deleted, edited, saved disappearing media)
 * for a single chatId belonging to the authenticated ownerUserId.
 * Ordered chronologically (oldest -> newest) for chat-style rendering.
 * Never includes ordinary untouched messages or the owner's own edits.
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  const chatId = Number(input?.chatId);
  if (!userId || !Number.isInteger(chatId) || chatId === 0) {
    return { items: [], hasMore: false, nextCursor: null, locked: true, isVip: false };
  }

  const limit = Math.min(100, Math.max(10, Number(input?.limit) || 50));
  const includeAll = Boolean(input?.includeAll);
  const beforeTimestamp =
    input?.beforeTimestamp !== undefined && input?.beforeTimestamp !== null
      ? Number(input.beforeTimestamp)
      : null;
  const beforeId =
    input?.beforeId !== undefined && input?.beforeId !== null
      ? Number(input.beforeId)
      : null;

  const user = await getUserById(userId);
  const hasPro = isProActive(user);
  const showSelf = user?.notifySelfDeleted === 1;

  const conditions = [
    eq(messages.ownerUserId, userId),
    eq(messages.chatId, chatId),
  ];
  if (!includeAll) {
    conditions.push(
      sql`(${messages.isDeleted} = 1 OR ${messages.editedCount} > 0 OR ${messages.isSavedMedia} = 1)`
    );
  }

  if (Number.isFinite(beforeTimestamp) && beforeTimestamp > 0) {
    if (Number.isFinite(beforeId) && beforeId > 0) {
      conditions.push(
        sql`(${messages.timestamp} < ${beforeTimestamp} OR (${messages.timestamp} = ${beforeTimestamp} AND ${messages.id} < ${beforeId}))`
      );
    } else {
      conditions.push(sql`${messages.timestamp} < ${beforeTimestamp}`);
    }
  }

  // Fetch extra rows to compensate for filtering out owner's own edits/deletions
  const batchLimit = includeAll ? Math.min(200, limit + 1) : Math.min(250, limit * 2 + 20);

  const [rawRows, vipRow] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(...conditions))
      .orderBy(desc(messages.timestamp))
      .limit(batchLimit)
      .all(),
    db
      .select()
      .from(vipChats)
      .where(and(eq(vipChats.ownerUserId, userId), eq(vipChats.chatId, chatId)))
      .get(),
  ]);

  const visibleRows = rawRows.filter((r) => {
    if (includeAll) return true;
    const isOwn =
      r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId);
    if (!isOwn) return true;
    const isDeleted = Boolean(r.isDeleted);
    const isSaved = Boolean(r.isSavedMedia);
    // Always hide owner's own edits everywhere (even legacy rows)
    if (!isDeleted && !isSaved && (r.editedCount || 0) > 0) return false;
    return showSelf || isSaved;
  });

  // Sort DESC deterministically by timestamp, then id
  visibleRows.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0) || (b.id || 0) - (a.id || 0));

  const pageDesc = visibleRows.slice(0, limit);
  const hasMore = visibleRows.length > limit || rawRows.length >= batchLimit;
  const oldest = pageDesc[pageDesc.length - 1] || null;
  const nextCursor =
    hasMore && oldest ? { beforeTimestamp: oldest.timestamp, beforeId: oldest.id } : null;

  // Return chronologically (oldest -> newest) for chat UI
  const items = pageDesc.reverse().map((r) => {
    const isOwn =
      r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId);
    const isDeleted = Boolean(r.isDeleted);
    const isSaved = Boolean(r.isSavedMedia);
    const hasMedia = Boolean(r.mediaType);
    const canServeMedia = Boolean(
      r.localMediaPath || (r.fileId && DISK_MEDIA_TYPES.has(r.mediaType))
    );
    // Never expose owner's own edits as edit events even in full-history mode
    const hideOwnEdit = isOwn && !isDeleted && !isSaved && (r.editedCount || 0) > 0;
    return {
      id: r.id,
      chatId: r.chatId,
      messageId: r.messageId,
      senderId: r.senderId,
      senderName: r.senderName || 'User',
      text: hasPro ? r.text || '' : '',
      previousText: hasPro && !hideOwnEdit ? r.previousText || null : null,
      mediaType: r.mediaType,
      hasMedia,
      mediaUrl: hasPro && hasMedia && canServeMedia ? `/api/media/${r.id}` : null,
      timestamp: r.timestamp,
      deletedAt: r.deletedAt,
      isDeleted,
      isSavedMedia: isSaved,
      editedCount: hideOwnEdit ? 0 : r.editedCount || 0,
      isVip: Boolean(vipRow),
      isOwn,
      locked: !hasPro,
      lifetimeSec: r.deletedAt && r.deletedAt >= r.timestamp ? r.deletedAt - r.timestamp : null,
    };
  });

  return {
    items,
    hasMore,
    nextCursor,
    locked: !hasPro,
    isVip: Boolean(vipRow),
  };
}
