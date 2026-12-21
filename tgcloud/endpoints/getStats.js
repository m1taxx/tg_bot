import {
  getDeletionStats,
  getUserById,
  listVipChats,
  isProActive,
  formatDateShort,
} from '../lib/db_helpers.js';

/**
 * Returns mini-Wrapped deletion statistics and account metadata for the Mini App.
 * Called via: Telegram.WebApp.Serverless.call('getStats', { days: 7 | 30 })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) return { plan: 'free', isPro: false, subscriptionUntil: null, isConnected: false, stats: null };

  const days = Number(input?.days) === 30 ? 30 : 7;
  const [user, stats, vips] = await Promise.all([
    getUserById(userId),
    getDeletionStats(userId, days),
    listVipChats(userId),
  ]);

  const pro = isProActive(user);

  return {
    plan: pro ? 'pro' : 'free',
    isPro: pro,
    subscriptionUntil: pro && user?.subscriptionUntil ? user.subscriptionUntil : null,
    subscriptionUntilLabel: pro && user?.subscriptionUntil ? formatDateShort(user.subscriptionUntil) : null,
    isConnected: Boolean(user?.isEnabled && user?.businessConnectionId),
    vipCount: vips.length,
    days,
    stats,
  };
}
