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
import { escapeHtml, formatDuration, truncate } from '../lib/format.js';
import { sendAlertWithMedia } from '../lib/media.js';
import { buildPaywallKeyboard } from '../lib/ui.js';
import { t } from '../lib/i18n.js';

export default async function (deletedEvent) {
  if (
    !deletedEvent ||
    !deletedEvent.business_connection_id ||
    !deletedEvent.chat?.id ||
    !Array.isArray(deletedEvent.message_ids) ||
    deletedEvent.message_ids.length === 0
  ) {
    return;
  }

  const connId = deletedEvent.business_connection_id;
  const chatId = deletedEvent.chat.id;
  const owner = await getUserByBusinessConnectionId(connId);

  if (!owner || !owner.isEnabled) {
    return;
  }

  const strings = t(owner.lang);
  const now = Math.floor(Date.now() / 1000);
  const vip = await isVipChat(owner.userId, chatId);
  const hasPro = isProActive(owner);
  const isBulk = deletedEvent.message_ids.length >= 5;

  if (isBulk && owner.notifyBulkDelete !== 0) {
    try {
      await api.sendMessage({
        chat_id: owner.userChatId,
        text: strings.bulk_deleted_alert(deletedEvent.message_ids.length, chatId, vip),
        parse_mode: 'HTML',
        reply_markup: hasPro ? undefined : buildPaywallKeyboard(strings),
      });
    } catch (err) {
      if (isBotBlockedError(err)) {
        await disableUser(owner.userId);
        return;
      }
      console.warn('bulk delete notify error:', err?.description || err?.message || err);
    }
  }

  for (const msgId of deletedEvent.message_ids) {
    try {
      const saved = await getMessageStrict(connId, chatId, msgId);
      if (!saved) {
        continue;
      }

      // Always persist deletion in DB so data stays intact when user activates Pro
      await db
        .update(messages)
        .set({ isDeleted: 1, deletedAt: now })
        .where(
          and(
            eq(messages.id, saved.id),
            eq(messages.businessConnectionId, connId)
          )
        )
        .run();

      if (owner.notifyDeleted === 0) {
        continue;
      }

      const lifetimeSec = Math.max(0, now - (saved.timestamp || now));
      const lifetimeStr = formatDuration(lifetimeSec, strings);
      const sender = escapeHtml(saved.senderName || strings.unknown_user);

      // Free / expired trial: send teaser (who/when/VIP), hide message text & media
      if (!hasPro) {
        await api.sendMessage({
          chat_id: owner.userChatId,
          text: strings.locked_deleted_alert(sender, lifetimeStr, chatId, vip, Boolean(saved.mediaType)),
          parse_mode: 'HTML',
          reply_markup: buildPaywallKeyboard(strings),
        });
        continue;
      }

      const parts = [
        strings.deleted_header(sender, vip),
        strings.lifetime_label(lifetimeStr),
        strings.chat_id_label(chatId),
      ];

      // Fetch replied-to message context if available in the same isolated chat
      if (saved.replyToMessageId) {
        const replyMsg = await getMessageStrict(connId, chatId, saved.replyToMessageId);
        if (replyMsg && (replyMsg.text || replyMsg.mediaType)) {
          const replyPreview = replyMsg.text
            ? escapeHtml(truncate(replyMsg.text, 220))
            : strings.media_label(replyMsg.mediaType);
          parts.push('', `${strings.reply_context_label} <i>${replyPreview}</i>`);
        }
      }

      if (saved.mediaType) {
        parts.push('', strings.media_label(saved.mediaType));
      }

      if (saved.text) {
        parts.push('', escapeHtml(truncate(saved.text, 3000)));
      } else if (!saved.mediaType) {
        parts.push('', `<i>${escapeHtml(strings.no_text)}</i>`);
      }

      const alertHtml = parts.join('\n');

      await sendAlertWithMedia(
        owner.userChatId,
        alertHtml,
        saved.mediaType,
        saved.fileId,
        strings.media_forward_failed
      );
    } catch (err) {
      if (isBotBlockedError(err)) {
        await disableUser(owner.userId);
        return;
      }
      const code = err?.error_code ?? err?.code;
      const retryAfter = Number(err?.parameters?.retry_after);
      if (code === 429 && Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 10) {
        await new Promise((r) => setTimeout(r, (retryAfter + 0.5) * 1000));
        continue;
      }
      console.warn('deleted_business_messages item error:', msgId, err?.description || err?.message || err);
    }
  }
}
