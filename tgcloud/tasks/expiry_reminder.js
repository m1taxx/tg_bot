import { api } from 'sdk';
import {
  getUserById,
  isProActive,
  formatDateShort,
  markExpiryReminded,
  disableUser,
  isBotBlockedError,
} from '../lib/db_helpers.js';
import { BOT_CONFIG } from '../lib/config.js';
import { t } from '../lib/i18n.js';
import { buildExpiryReminderKeyboard } from '../lib/ui.js';

/**
 * Delayed background task that notifies a user roughly 1 day before their
 * Pro trial or subscription expires.
 */
export default async function (payload) {
  const userId = payload?.userId;
  if (!userId) return;

  const user = await getUserById(userId);
  if (!user || !user.userChatId || !isProActive(user) || !user.subscriptionUntil) {
    return;
  }

  const now = Math.floor(Date.now() / 1000);
  const remainingSec = user.subscriptionUntil - now;

  // Only fire within the reminder window and never duplicate for the same expiry timestamp
  if (remainingSec <= 0 || remainingSec > BOT_CONFIG.expiryReminderSeconds + 3600) {
    return;
  }
  if (user.expiryRemindedUntil === user.subscriptionUntil) {
    return;
  }

  const strings = t(user.lang);
  try {
    await api.sendMessage({
      chat_id: user.userChatId,
      text: strings.expiry_reminder_text(formatDateShort(user.subscriptionUntil)),
      parse_mode: 'HTML',
      reply_markup: buildExpiryReminderKeyboard(strings),
    });
    await markExpiryReminded(user.userId, user.subscriptionUntil);
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(user.userId);
      return;
    }
    console.warn('expiry_reminder send error:', err?.description || err?.message || err);
  }
}
