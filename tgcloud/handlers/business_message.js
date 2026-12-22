import { api, db } from 'sdk';
import { messages } from '../schema.js';
import {
  getUserByBusinessConnectionId,
  getMessageStrict,
  upsertAndDetectProfileChange,
  isProActive,
  disableUser,
  isBotBlockedError,
} from '../lib/db_helpers.js';
import { escapeHtml, formatSenderName } from '../lib/format.js';
import { extractMedia, sendAlertWithMedia } from '../lib/media.js';
import { buildPaywallKeyboard } from '../lib/ui.js';
import { t } from '../lib/i18n.js';

const SAVE_TRIGGERS = new Set(['.', '!', '+', 'save', 'сохр', 'збережи']);

async function trySaveReplyMedia(message, owner, hasPro, strings) {
  const reply = message.reply_to_message;
  if (!reply) return;

  // Trigger only for messages sent by the account owner
  if (message.from?.id !== owner.userId) return;

  const { mediaType, fileId } = extractMedia(reply);
  if (!mediaType || !fileId) return;

  const cmdText = String(message.text ?? message.caption ?? '').trim().toLowerCase();
  const isProtected = Boolean(reply.has_protected_content);
  const isQuickTrigger = SAVE_TRIGGERS.has(cmdText);

  if (!isProtected && !isQuickTrigger) return;

  const replySender = escapeHtml(formatSenderName(reply.from, strings.unknown_user));

  try {
    if (!hasPro) {
      await api.sendMessage({
        chat_id: owner.userChatId,
        text: strings.locked_reply_media_alert(replySender, message.chat.id, mediaType),
        parse_mode: 'HTML',
        reply_markup: buildPaywallKeyboard(strings),
      });
      return;
    }

    const lines = [
      strings.reply_saved_header(replySender),
      strings.chat_id_label(message.chat.id),
      strings.media_label(mediaType),
    ];
    const caption = reply.caption ? escapeHtml(reply.caption) : '';
    if (caption) {
      lines.push('', caption);
    }

    await sendAlertWithMedia(
      owner.userChatId,
      lines.join('\n'),
      mediaType,
      fileId,
      strings.media_forward_failed
    );
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(owner.userId);
      return;
    }
    console.warn('reply media save error:', err?.description || err?.message || err);
  }
}

export default async function (message) {
  if (!message || !message.business_connection_id || !message.chat?.id || !message.message_id) {
    return;
  }

  const owner = await getUserByBusinessConnectionId(message.business_connection_id);
  if (!owner || !owner.isEnabled) {
    return;
  }

  const strings = t(owner.lang);
  const hasPro = isProActive(owner);

  // Detect contact name/username changes when profile monitor is enabled
  if (owner.notifyProfileChange !== 0 && message.from?.id && message.from.id !== owner.userId) {
    try {
      const change = await upsertAndDetectProfileChange(owner.userId, message.from);
      if (change) {
        if (!hasPro) {
          await api.sendMessage({
            chat_id: owner.userChatId,
            text: strings.locked_profile_alert(message.chat.id),
            parse_mode: 'HTML',
            reply_markup: buildPaywallKeyboard(strings),
          });
        } else {
          const fullName = (p) => [p.firstName, p.lastName].filter(Boolean).join(' ').trim();
          const oldName = escapeHtml(fullName(change.oldProfile));
          const newName = escapeHtml(fullName(change.newProfile));
          const oldUser = escapeHtml(change.oldProfile.username || '');
          const newUser = escapeHtml(change.newProfile.username || '');
          await api.sendMessage({
            chat_id: owner.userChatId,
            text: strings.profile_changed_alert(oldName, newName, oldUser, newUser, message.chat.id),
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          });
        }
      }
    } catch (err) {
      if (isBotBlockedError(err)) {
        await disableUser(owner.userId);
        return;
      }
      console.warn('profile monitor error:', err?.description || err?.message || err);
    }
  }

  // Attempt to capture disappearing/protected media when owner replies to it.
  await trySaveReplyMedia(message, owner, hasPro, strings);

  const { mediaType, fileId } = extractMedia(message);
  const textContent = message.text ?? message.caption ?? null;

  // Avoid storing completely empty service events (e.g. pinned notice without text/media)
  if (textContent === null && !mediaType) {
    return;
  }

  const existing = await getMessageStrict(
    message.business_connection_id,
    message.chat.id,
    message.message_id
  );
  if (existing) {
    return;
  }

  const senderId = message.from?.id ?? null;
  const senderName = formatSenderName(message.from, strings.unknown_user);
  const replyToMessageId = message.reply_to_message?.message_id ?? null;
  const timestamp = message.date || Math.floor(Date.now() / 1000);

  try {
    await db
      .insert(messages)
      .values({
        ownerUserId: owner.userId,
        businessConnectionId: message.business_connection_id,
        chatId: message.chat.id,
        messageId: message.message_id,
        replyToMessageId,
        senderId,
        senderName,
        text: textContent,
        mediaType,
        fileId,
        timestamp,
        isDeleted: 0,
        deletedAt: null,
        editedCount: 0,
      })
      .run();
  } catch (err) {
    console.error('business_message insert error:', err?.message || err);
  }
}
