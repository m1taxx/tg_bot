import { api, tasks } from 'sdk';
import {
  upsertBusinessConnection,
  grantProDays,
  grantReferralRewardIfEligible,
  getTrialClaim,
  formatDateShort,
  disableUser,
  isBotBlockedError,
} from '../lib/db_helpers.js';
import { BOT_CONFIG } from '../lib/config.js';
import { detectLang, t } from '../lib/i18n.js';

export default async function (businessConnection) {
  if (!businessConnection || !businessConnection.id || !businessConnection.user?.id) {
    return;
  }

  const fallbackLang = detectLang(businessConnection.user.language_code);
  let user = await upsertBusinessConnection(businessConnection, fallbackLang);
  const strings = t(user.lang);

  // Do not attempt to send notifications when disabled.
  if (!user.isEnabled) {
    return;
  }

  // Auto-grant 7-day Pro trial once per Telegram user (survives /delete_my_data)
  let text = strings.connected_ok;
  const claim = await getTrialClaim(user.userId);
  const alreadyClaimed = Boolean(user.trialUsed || claim?.trialClaimedAt);
  if (!alreadyClaimed) {
    const updated = await grantProDays(user.userId, BOT_CONFIG.trialDays, { markTrialUsed: true });
    if (updated) {
      user = updated;
      text += `\n\n${strings.trial_activated(BOT_CONFIG.trialDays, formatDateShort(updated.subscriptionUntil))}`;

      // Schedule reminder roughly 1 day before trial ends (Serverless tasks queue)
      const now = Math.floor(Date.now() / 1000);
      const delay = Math.max(60, updated.subscriptionUntil - now - BOT_CONFIG.expiryReminderSeconds);
      await tasks
        .enqueue('expiry_reminder', { userId: updated.userId }, { delay })
        .catch(() => {});
    }
  }

  // Grant referral bonus to inviter only after the invited user actually connects
  if (user.referredBy && !user.referralRewarded) {
    const referrer = await grantReferralRewardIfEligible(user);
    if (referrer && referrer.userChatId) {
      const refStrings = t(referrer.lang);
      await api
        .sendMessage({
          chat_id: referrer.userChatId,
          text: refStrings.ref_bonus_awarded(
            BOT_CONFIG.referralBonusDays,
            formatDateShort(referrer.subscriptionUntil)
          ),
          parse_mode: 'HTML',
        })
        .catch(() => {});
    }
  }

  try {
    await api.sendMessage({
      chat_id: user.userChatId,
      text,
      parse_mode: 'HTML',
    });
  } catch (err) {
    if (isBotBlockedError(err)) {
      await disableUser(user.userId);
      return;
    }
    console.warn('business_connection notify error:', err?.description || err?.message || err);
  }
}
