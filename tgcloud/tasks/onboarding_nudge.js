import { api } from 'sdk';
import { getUserById, markNudgeSent, disableUser, isBotBlockedError } from '../lib/db_helpers.js';
import { t } from '../lib/i18n.js';
import { BOT_CONFIG } from '../lib/config.js';
import { buildOnboardingKeyboard } from '../lib/ui.js';

/**
 * Background task enqueued on /start when a user hasn't connected the bot yet.
 * Fires after BOT_CONFIG.nudgeDelaySeconds (default: 60s).
 * Skips silently if the user already connected, deleted their data, or was nudged.
 */
export default async function (input) {
  const userId = input?.userId;
  if (!userId) return;

  const user = await getUserById(userId);
  if (!user) return;
  if (user.isEnabled === 1 || user.businessConnectionId) return;
  if (user.nudgeSent === 1) return;

  const strings = t(user.lang);
  const text = strings.nudge_text(BOT_CONFIG.username);
  const replyMarkup = buildOnboardingKeyboard(strings, user.userId);

  try {
    if (BOT_CONFIG.guideVideoFileId) {
      await api.sendVideo({
        chat_id: user.userChatId,
        video: BOT_CONFIG.guideVideoFileId,
        caption: text,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      });
    } else {
      await api.sendMessage({
        chat_id: user.userChatId,
        text,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      });
    }
    await markNudgeSent(user.userId);
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(user.userId);
      return;
    }
    console.warn('onboarding_nudge error:', err?.description || err?.message || err);
  }
}
