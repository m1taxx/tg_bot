import { api, db } from 'sdk';
import { and, eq } from 'sdk/db';
import { messages } from '../schema.js';
import {
  getUserByBusinessConnectionId,
  getMessageStrict,
  isVipChat,
  isProActive,
  disableUser,
  isBotBlockedError,
} from '../lib/db_helpers.js';
import { isMinorTypo, buildWordDiffHtml } from '../lib/diff.js';
import { escapeHtml, formatSenderName, truncate } from '../lib/format.js';
import { extractMedia } from '../lib/media.js';
import { buildPaywallKeyboard } from '../lib/ui.js';
import { t } from '../lib/i18n.js';

export default async function (message) {
  if (!message || !message.business_connection_id || !message.chat?.id || !message.message_id) {
    return;
  }

  const owner = await getUserByBusinessConnectionId(message.business_connection_id);
  if (!owner || !owner.isEnabled) {
    return;
  }

  const strings = t(owner.lang);
  const newText = message.text ?? message.caption ?? '';
  const { mediaType, fileId } = extractMedia(message);
  const senderName = formatSenderName(message.from, strings.unknown_user);

  const prev = await getMessageStrict(
    message.business_connection_id,
    message.chat.id,
    message.message_id
  );

  // Never track or notify about the owner's own message edits anywhere.
  const isOwnMessage =
    (message.from?.id !== null &&
      message.from?.id !== undefined &&
      Number(message.from.id) === Number(owner.userId)) ||
    (prev?.senderId !== null &&
      prev?.senderId !== undefined &&
      Number(prev.senderId) === Number(owner.userId));

  if (isOwnMessage) {
    if (prev) {
      await db
        .update(messages)
        .set({
          text: newText || null,
          mediaType: mediaType ?? prev.mediaType,
          fileId: fileId ?? prev.fileId,
        })
        .where(
          and(
            eq(messages.id, prev.id),
            eq(messages.businessConnectionId, message.business_connection_id)
          )
        )
        .run()
        .catch(() => {});
    }
    return;
  }

  // If the original message wasn't stored yet, save current snapshot and return silently.
  if (!prev) {
    try {
      await db
        .insert(messages)
        .values({
          ownerUserId: owner.userId,
          businessConnectionId: message.business_connection_id,
          chatId: message.chat.id,
          messageId: message.message_id,
          replyToMessageId: message.reply_to_message?.message_id ?? null,
          senderId: message.from?.id ?? null,
          senderName,
          text: newText || null,
          mediaType,
          fileId,
          timestamp: message.date || Math.floor(Date.now() / 1000),
          isDeleted: 0,
          deletedAt: null,
          editedCount: 1,
        })
        .run();
    } catch (err) {
      console.error('edited_business_message insert fallback error:', err?.message || err);
    }
    return;
  }

  const oldText = prev.text ?? '';

  // Always update DB snapshot strictly scoped to the same business_connection_id
  try {
    await db
      .update(messages)
      .set({
        text: newText || null,
        previousText: oldText && oldText !== newText ? oldText : prev.previousText ?? null,
        mediaType: mediaType ?? prev.mediaType,
        fileId: fileId ?? prev.fileId,
        editedCount: (prev.editedCount || 0) + 1,
      })
      .where(
        and(
          eq(messages.id, prev.id),
          eq(messages.businessConnectionId, message.business_connection_id)
        )
      )
      .run();
  } catch (err) {
    console.error('edited_business_message update error:', err?.message || err);
  }

  // Skip alert if user muted edit notifications or text did not change.
  if (owner.notifyEdited === 0 || oldText === newText) {
    return;
  }

  const minDiff = Number(owner.minEditDiffChars) || 3;
  if (isMinorTypo(oldText, newText, minDiff)) {
    return;
  }

  const vip = await isVipChat(owner.userId, message.chat.id);
  const hasPro = isProActive(owner);

  try {
    // Free / expired trial: send teaser (who/VIP/chatId), hide old/new diff
    if (!hasPro) {
      await api.sendMessage({
        chat_id: owner.userChatId,
        text: strings.locked_edited_alert(escapeHtml(senderName), message.chat.id, vip),
        parse_mode: 'HTML',
        reply_markup: buildPaywallKeyboard(strings),
      });
      return;
    }

    const safeOld = truncate(oldText, 1400);
    const safeNew = truncate(newText, 1400);
    let diffHtml = buildWordDiffHtml(safeOld, safeNew, {
      old: strings.diff_fallback_old,
      next: strings.diff_fallback_new,
    });

    // If HTML tags pushed the message past Telegram's safe limit, fall back to clean non-sliced blocks
    if (diffHtml.length > 3600) {
      diffHtml =
        `<b>${escapeHtml(strings.diff_fallback_old)}</b>\n<s>${escapeHtml(truncate(oldText, 1200))}</s>\n\n` +
        `<b>${escapeHtml(strings.diff_fallback_new)}</b>\n<b>${escapeHtml(truncate(newText, 1200))}</b>`;
    }

    const lines = [
      strings.edited_header(escapeHtml(senderName), vip),
      strings.chat_id_label(message.chat.id),
      '',
      diffHtml || escapeHtml(strings.no_text),
    ];

    await api.sendMessage({
      chat_id: owner.userChatId,
      text: lines.join('\n'),
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(owner.userId);
      return;
    }
    console.warn('edited_business_message notify error:', err?.description || err?.message || err);
  }
}
