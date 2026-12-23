import {
  getDeletionStats,
  getUserById,
  listVipChats,
  getSubscriptionProgress,
  formatDateShort,
} from '../lib/db_helpers.js';

/**
 * Returns deletion statistics, subscription progress, and notification settings for the Mini App.
 * Called via: Telegram.WebApp.Serverless.call('getStats', { days: 7 | 30 })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) {
    return {
      plan: 'free',
      isPro: false,
      trialUsed: false,
      subscriptionStartedAt: null,
      subscriptionUntil: null,
      subscriptionUntilLabel: null,
      daysLeft: 0,
      hoursLeft: 0,
      progressPercent: 0,
      isConnected: false,
      settings: { deleted: true, edited: true, bulk: true, profile: true, selfDeleted: false },
      stats: null,
    };
  }

  const days = Number(input?.days) === 30 ? 30 : 7;
  const [user, stats, vips] = await Promise.all([
    getUserById(userId),
    getDeletionStats(userId, days),
    listVipChats(userId),
  ]);

  const progress = getSubscriptionProgress(user);

  return {
    plan: progress.isPro ? 'pro' : 'free',
    isPro: progress.isPro,
    trialUsed: Boolean(user?.trialUsed),
    subscriptionStartedAt: progress.subscriptionStartedAt,
    subscriptionUntil: progress.subscriptionUntil,
    subscriptionUntilLabel: progress.subscriptionUntil ? formatDateShort(progress.subscriptionUntil) : null,
    daysLeft: progress.daysLeft,
    hoursLeft: progress.hoursLeft,
    progressPercent: progress.progressPercent,
    isConnected: Boolean(user?.isEnabled && user?.businessConnectionId),
    vipCount: vips.length,
    days,
    settings: {
      deleted: user ? user.notifyDeleted !== 0 : true,
      edited: user ? user.notifyEdited !== 0 : true,
      bulk: user ? user.notifyBulkDelete !== 0 : true,
      profile: user ? user.notifyProfileChange !== 0 : true,
      selfDeleted: user ? user.notifySelfDeleted === 1 : false,
    },
    stats,
  };
}
