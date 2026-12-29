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
  const onlyEvents = sql`(${messages.isDeleted} = 1 OR ${messages.editedCount} > 0 OR ${messages.isSavedMedia} = 1)`;
  if (filter === 'deleted') {
    conditions.push(eq(messages.isDeleted, 1));
  } else if (filter === 'edited') {
    conditions.push(sql`${messages.editedCount} > 0`);
  } else if (filter === 'media') {
    conditions.push(sql`${messages.mediaType} IS NOT NULL`);
    conditions.push(onlyEvents);
  } else {
    conditions.push(onlyEvents);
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

  // Always hide the owner's own edits everywhere (even legacy rows).
  // Own deletions appear only when notifySelfDeleted is enabled.
  const visibleRows = rows.filter((r) => {
    const isOwn = r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId);
    if (!isOwn) return true;
    const isDeleted = Boolean(r.isDeleted);
    const isSaved = Boolean(r.isSavedMedia);
    if (!isDeleted && !isSaved && (r.editedCount || 0) > 0) return false;
    return showSelf || isSaved;
  });

  const DISK_MEDIA_TYPES = new Set(['photo', 'voice', 'video_note', 'sticker']);

  let items = visibleRows.map((r) => {
    const isOwn = r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId);
    const hasMedia = Boolean(r.mediaType);
    const canServeMedia = Boolean(r.localMediaPath || (r.fileId && DISK_MEDIA_TYPES.has(r.mediaType)));
    return {
      id: r.id,
      chatId: r.chatId,
      messageId: r.messageId,
      senderId: r.senderId,
      senderName: r.senderName || 'User',
      text: hasPro ? (r.text || '') : '',
      previousText: hasPro ? (r.previousText || null) : null,
      mediaType: r.mediaType,
      hasMedia,
      mediaUrl: hasPro && hasMedia && canServeMedia ? `/api/media/${r.id}` : null,
      timestamp: r.timestamp,
      deletedAt: r.deletedAt,
      isDeleted: Boolean(r.isDeleted),
      isSavedMedia: Boolean(r.isSavedMedia),
      editedCount: r.editedCount || 0,
      isVip: vipSet.has(r.chatId),
      isOwn,
      locked: !hasPro,
      lifetimeSec: r.deletedAt && r.deletedAt >= r.timestamp ? r.deletedAt - r.timestamp : null,
    };
  });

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
