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
import { BOT_CONFIG } from '../lib/config.js';
import { escapeHtml, formatDuration, truncate } from '../lib/format.js';
import { sendAlertWithMedia } from '../lib/media.js';
import { buildPaywallKeyboard } from '../lib/ui.js';
import { t } from '../lib/i18n.js';

function isRetryable429(err) {
  const code = err?.error_code ?? err?.code;
  const retryAfter = Number(err?.parameters?.retry_after);
  if (code === 429 && Number.isFinite(retryAfter) && retryAfter > 0 && retryAfter <= 10) {
    return (retryAfter + 0.5) * 1000;
  }
  return 0;
}

async function sendWithRetry(fn, owner) {
  try {
    return await fn();
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(owner.userId);
      throw Object.assign(new Error('bot_blocked'), { isBlocked: true });
    }
    const waitMs = isRetryable429(err);
    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
      return await fn().catch(() => null);
    }
    console.warn('deleted_business_messages send error:', err?.description || err?.message || err);
    return null;
  }
}

function formatClockTime(unixSec) {
  if (!unixSec) return '';
  const d = new Date(unixSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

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
  const notifySelf = owner.notifySelfDeleted === 1;

  // Step 1: Persist every deleted message in DB and collect items eligible for notification.
  const notifyItems = [];
  for (const msgId of deletedEvent.message_ids) {
    try {
      const saved = await getMessageStrict(connId, chatId, msgId);
      if (!saved) {
        continue;
      }

      const isOwnMessage = saved.senderId !== null && saved.senderId !== undefined && Number(saved.senderId) === Number(owner.userId);

      // Persist deleted contact media to per-user local storage (best-effort)
      let localMediaPath = saved.localMediaPath ?? null;
      if (!isOwnMessage && saved.mediaType && saved.fileId && !localMediaPath && typeof api.__saveMediaFile === 'function') {
        const fileKey = `del_${chatId}_${msgId}_${saved.id}`;
        localMediaPath = await api.__saveMediaFile(owner.userId, fileKey, saved.fileId, saved.mediaType).catch(() => null);
      }

      await db
        .update(messages)
        .set({
          isDeleted: 1,
          deletedAt: now,
          ...(localMediaPath ? { localMediaPath } : {}),
        })
        .where(
          and(
            eq(messages.id, saved.id),
            eq(messages.businessConnectionId, connId)
          )
        )
        .run();

      // 1A: Silently archive own deletions when notifySelfDeleted is disabled (default).
      if (isOwnMessage && !notifySelf) {
        continue;
      }

      notifyItems.push(saved);
    } catch (err) {
      console.warn('deleted_business_messages db error:', msgId, err?.description || err?.message || err);
    }
  }

  if (notifyItems.length === 0) {
    return;
  }

  // Sort chronologically for clean digests
  notifyItems.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0) || (a.messageId || 0) - (b.messageId || 0));

  const count = notifyItems.length;
  const isBulk = count >= 5;

  // If user disabled both deleted and bulk alerts, stop here (DB already updated)
  if (!isBulk && owner.notifyDeleted === 0) return;
  if (isBulk && owner.notifyBulkDelete === 0 && owner.notifyDeleted === 0) return;

  try {
    // FREE / EXPIRED PRO: never spam individual alerts on bulk deletion; send one teaser
    if (!hasPro) {
      if (isBulk) {
        await sendWithRetry(
          () =>
            api.sendMessage({
              chat_id: owner.userChatId,
              text: strings.locked_bulk_deleted_alert(count, chatId, vip),
              parse_mode: 'HTML',
              reply_markup: buildPaywallKeyboard(strings),
            }),
          owner
        );
        return;
      }

      for (const saved of notifyItems) {
        const lifetimeSec = Math.max(0, now - (saved.timestamp || now));
        const lifetimeStr = formatDuration(lifetimeSec, strings);
        const sender = escapeHtml(saved.senderName || strings.unknown_user);
        await sendWithRetry(
          () =>
            api.sendMessage({
              chat_id: owner.userChatId,
              text: strings.locked_deleted_alert(sender, lifetimeStr, chatId, vip, Boolean(saved.mediaType)),
              parse_mode: 'HTML',
              reply_markup: buildPaywallKeyboard(strings),
            }),
          owner
        );
      }
      return;
    }

    // PRO — 2V hybrid bulk handling:
    // 16+ messages: single anti-spam alert (everything saved in archive)
    if (count >= 16) {
      if (owner.notifyBulkDelete === 0) return;
      const openAppMarkup = BOT_CONFIG.miniAppUrl
        ? {
            inline_keyboard: [
              [{ text: strings.btn_open_app, web_app: { url: BOT_CONFIG.miniAppUrl } }],
            ],
          }
        : undefined;
      await sendWithRetry(
        () =>
          api.sendMessage({
            chat_id: owner.userChatId,
            text: strings.bulk_archive_only_alert(count, chatId, vip),
            parse_mode: 'HTML',
            reply_markup: openAppMarkup,
          }),
        owner
      );
      return;
    }

    // 5–15 messages: single digest inside <blockquote> (+ media follow-ups if any)
    if (count >= 5) {
      if (owner.notifyBulkDelete === 0 && owner.notifyDeleted === 0) return;
      const header = strings.bulk_digest_header(count, chatId, vip);
      const lines = notifyItems.map((saved) => {
        const sender = escapeHtml(saved.senderName || strings.unknown_user);
        const clock = formatClockTime(saved.timestamp);
        const mediaTag = saved.mediaType ? ` [${escapeHtml(saved.mediaType)}]` : '';
        const textBody = saved.text
          ? escapeHtml(truncate(saved.text, 220))
          : saved.mediaType
            ? ''
            : escapeHtml(strings.no_text);
        return `• <b>${sender}</b>${clock ? ` (${clock})` : ''}:${mediaTag}${textBody ? ` ${textBody}` : ''}`;
      });

      // Split into <= 3500-char chunks inside <blockquote>
      const chunks = [];
      let current = [];
      let currentLen = 0;
      for (const line of lines) {
        if (current.length > 0 && currentLen + line.length + 1 > 3400) {
          chunks.push(current.join('\n'));
          current = [];
          currentLen = 0;
        }
        current.push(line);
        currentLen += line.length + 1;
      }
      if (current.length > 0) chunks.push(current.join('\n'));

      for (let i = 0; i < chunks.length; i++) {
        const partLabel = chunks.length > 1 ? ` (${i + 1}/${chunks.length})` : '';
        const text = `${i === 0 ? header : `${header}${partLabel}`}\n\n<blockquote>${chunks[i]}</blockquote>`;
        await sendWithRetry(
          () =>
            api.sendMessage({
              chat_id: owner.userChatId,
              text,
              parse_mode: 'HTML',
            }),
          owner
        );
      }

      // Send any attached media right after the digest (without duplicating long text)
      for (const saved of notifyItems) {
        if (!saved.mediaType || !saved.fileId) continue;
        const sender = escapeHtml(saved.senderName || strings.unknown_user);
        const caption = `📎 <b>${sender}</b> — <code>${escapeHtml(saved.mediaType)}</code>`;
        await sendWithRetry(
          () =>
            sendAlertWithMedia(
              owner.userChatId,
              caption,
              saved.mediaType,
              saved.fileId,
              strings.media_forward_failed
            ),
          owner
        );
      }
      return;
    }

    // 1–4 messages: individual alerts with full context (same as before)
    if (owner.notifyDeleted === 0) return;
    for (const saved of notifyItems) {
      const lifetimeSec = Math.max(0, now - (saved.timestamp || now));
      const lifetimeStr = formatDuration(lifetimeSec, strings);
      const sender = escapeHtml(saved.senderName || strings.unknown_user);

      const parts = [
        strings.deleted_header(sender, vip),
        strings.lifetime_label(lifetimeStr),
        strings.chat_id_label(chatId),
      ];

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

      await sendWithRetry(
        () =>
          sendAlertWithMedia(
            owner.userChatId,
            alertHtml,
            saved.mediaType,
            saved.fileId,
            strings.media_forward_failed
          ),
        owner
      );
    }
  } catch (err) {
    if (err?.isBlocked) return;
    console.warn('deleted_business_messages fatal:', err?.description || err?.message || err);
  }
}
