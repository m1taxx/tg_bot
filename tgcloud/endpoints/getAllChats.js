import { db } from 'sdk';
import { desc, eq } from 'sdk/db';
import { messages, vipChats } from '../schema.js';
import { getUserById, isProActive } from '../lib/db_helpers.js';

/**
 * Returns ALL chats saved in SQLite for the authenticated ownerUserId
 * (including chats wiped via Telegram "Delete chat" where no deleted_business_messages
 * event was emitted). Grouped by chatId and sorted DESC by latest message timestamp.
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) {
    return { chats: [], totalChats: 0, locked: true };
  }

  const limit = Math.min(100, Math.max(10, Number(input?.limit) || 60));
  const user = await getUserById(userId);
  const hasPro = isProActive(user);

  const [rawRows, vipRows] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(eq(messages.ownerUserId, userId))
      .orderBy(desc(messages.timestamp))
      .limit(1000)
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
    const isEdited = !isOwn && (r.editedCount || 0) > 0;
    const isEvent = isDeleted || isSaved || isEdited;
    const key = String(r.chatId);
    const ts = Number(r.timestamp) || 0;

    if (!chatMap.has(key)) {
      chatMap.set(key, {
        chatId: r.chatId,
        name: !isOwn && r.senderName ? r.senderName : null,
        senderId: !isOwn && r.senderId ? r.senderId : null,
        totalMessages: 0,
        eventCount: 0,
        lastTimestamp: ts,
        lastText: hasPro ? (r.text || '') : '',
        lastMediaType: r.mediaType || null,
        lastIsOwn: isOwn,
        isVip: vipSet.has(key),
        locked: !hasPro,
      });
    }

    const entry = chatMap.get(key);
    entry.totalMessages += 1;
    if (isEvent) entry.eventCount += 1;

    if (!isOwn) {
      if (!entry.name && r.senderName) entry.name = r.senderName;
      if (!entry.senderId && r.senderId) entry.senderId = r.senderId;
    }

    if (ts > entry.lastTimestamp) {
      entry.lastTimestamp = ts;
      entry.lastText = hasPro ? (r.text || '') : '';
      entry.lastMediaType = r.mediaType || null;
      entry.lastIsOwn = isOwn;
    }
  }

  const allChats = [...chatMap.values()]
    .map((c) => ({
      ...c,
      name: c.name || `ID ${c.chatId}`,
    }))
    .sort((a, b) => (b.lastTimestamp || 0) - (a.lastTimestamp || 0));

  return {
    chats: allChats.slice(0, limit),
    totalChats: allChats.length,
    locked: !hasPro,
  };
}
