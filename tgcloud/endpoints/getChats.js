import { db } from 'sdk';
import { and, desc, eq, sql } from 'sdk/db';
import { messages, vipChats } from '../schema.js';
import { getUserById, isProActive } from '../lib/db_helpers.js';

/**
 * Returns a Telegram-style list of dialogs (grouped by chatId) that have
 * at least one caught event (deleted, edited, or saved disappearing media),
 * sorted DESC by the latest event timestamp.
 *
 * Strictly scoped to ownerUserId, hides owner's own edits everywhere,
 * respects notifySelfDeleted, and enforces the Pro paywall on text previews.
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) {
    return { chats: [], locked: true };
  }

  const limit = Math.min(100, Math.max(10, Number(input?.limit) || 50));
  const user = await getUserById(userId);
  const hasPro = isProActive(user);
  const showSelf = user?.notifySelfDeleted === 1;

  const [rawRows, vipRows] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.ownerUserId, userId),
          sql`(${messages.isDeleted} = 1 OR ${messages.editedCount} > 0 OR ${messages.isSavedMedia} = 1)`
        )
      )
      .orderBy(desc(messages.timestamp))
      .limit(500)
      .all(),
    db
      .select()
      .from(vipChats)
      .where(eq(vipChats.ownerUserId, userId))
      .all(),
  ]);

  const vipSet = new Set(vipRows.map((v) => String(v.chatId)));
  const chatMap = new Map();

  for (const r of rawRows) {
    const isOwn =
      r.senderId !== null && r.senderId !== undefined && Number(r.senderId) === Number(userId);
    const isDeleted = Boolean(r.isDeleted);
    const isSaved = Boolean(r.isSavedMedia);
    const isEdited = (r.editedCount || 0) > 0;

    // Always hide owner's own edits everywhere
    if (isOwn && !isDeleted && !isSaved && isEdited) continue;
    if (isOwn && !showSelf && !isSaved) continue;

    const key = String(r.chatId);
    const eventTs = Number(r.deletedAt || r.timestamp) || 0;
    const eventType = isDeleted ? 'deleted' : isSaved ? 'saved' : 'edited';

    if (!chatMap.has(key)) {
      chatMap.set(key, {
        chatId: r.chatId,
        name: !isOwn && r.senderName ? r.senderName : null,
        senderId: !isOwn && r.senderId ? r.senderId : null,
        eventCount: 0,
        lastTimestamp: eventTs,
        lastType: eventType,
        lastText: hasPro ? (r.text || '') : '',
        lastMediaType: r.mediaType || null,
        isVip: vipSet.has(key),
        locked: !hasPro,
      });
    }

    const entry = chatMap.get(key);
    entry.eventCount += 1;

    // Prefer non-owner name/senderId for the dialog title & avatar
    if (!isOwn) {
      if (!entry.name && r.senderName) entry.name = r.senderName;
      if (!entry.senderId && r.senderId) entry.senderId = r.senderId;
    }

    if (eventTs > entry.lastTimestamp) {
      entry.lastTimestamp = eventTs;
      entry.lastType = eventType;
      entry.lastText = hasPro ? (r.text || '') : '';
      entry.lastMediaType = r.mediaType || null;
    }
  }

  const chats = [...chatMap.values()]
    .map((c) => ({
      ...c,
      name: c.name || `ID ${c.chatId}`,
    }))
    .sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0))
    .slice(0, limit);

  return {
    chats,
    locked: !hasPro,
  };
}
