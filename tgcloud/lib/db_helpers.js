import { api, db } from 'sdk';
import { eq, and, desc, sql } from 'sdk/db';
import { users, messages, vipChats, contactProfiles, payments, trialClaims, botState } from '../schema.js';
import { BOT_CONFIG } from './config.js';

export const RETENTION_DAYS_BY_PLAN = {
  free: 30,
  pro: 365,
};

export function isProActive(user) {
  if (!user || user.plan !== 'pro') return false;
  if (!user.subscriptionUntil) return true;
  return user.subscriptionUntil > Math.floor(Date.now() / 1000);
}

export function getEffectivePlan(user) {
  return isProActive(user) ? 'pro' : 'free';
}

export function formatDateShort(unixSec) {
  if (!unixSec) return '';
  const d = new Date(unixSec * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function getSubscriptionProgress(user) {
  const pro = isProActive(user);
  const now = Math.floor(Date.now() / 1000);
  const until = user?.subscriptionUntil || null;
  const startedAt = user?.subscriptionStartedAt || null;

  if (!pro || !until) {
    return {
      isPro: pro,
      subscriptionStartedAt: startedAt,
      subscriptionUntil: until,
      remainingSec: 0,
      daysLeft: 0,
      hoursLeft: 0,
      progressPercent: 0,
    };
  }

  const remainingSec = Math.max(0, until - now);
  const daysLeft = Math.floor(remainingSec / 86400);
  const hoursLeft = Math.floor((remainingSec % 86400) / 3600);

  let totalSpan = startedAt && until > startedAt ? until - startedAt : BOT_CONFIG.trialDays * 86400;
  if (remainingSec > totalSpan) totalSpan = remainingSec;
  const progressPercent = Math.max(2, Math.min(100, Math.round((remainingSec / totalSpan) * 100)));

  return {
    isPro: true,
    subscriptionStartedAt: startedAt,
    subscriptionUntil: until,
    remainingSec,
    daysLeft,
    hoursLeft,
    progressPercent,
  };
}

export function isBotBlockedError(err) {
  const code = err?.error_code ?? err?.code;
  const descText = String(err?.description || err?.message || '').toLowerCase();
  return (
    code === 403 ||
    descText.includes('bot was blocked') ||
    descText.includes('user is deactivated') ||
    descText.includes('chat not found')
  );
}

export async function getUserById(userId) {
  return db.select().from(users).where(eq(users.userId, userId)).get();
}

export async function getUserByBusinessConnectionId(businessConnectionId) {
  if (!businessConnectionId) return null;
  return db
    .select()
    .from(users)
    .where(eq(users.businessConnectionId, businessConnectionId))
    .get();
}

export async function ensureUser({ userId, userChatId, lang = 'ru', referredBy = null }) {
  const existing = await getUserById(userId);
  if (existing) {
    return existing;
  }
  const now = Math.floor(Date.now() / 1000);
  await db
    .insert(users)
    .values({
      userId,
      userChatId: userChatId ?? userId,
      isEnabled: 0,
      lang,
      plan: 'free',
      subscriptionStartedAt: null,
      subscriptionUntil: null,
      expiryRemindedUntil: null,
      trialUsed: 0,
      referredBy: referredBy && referredBy !== userId ? referredBy : null,
      referralRewarded: 0,
      minEditDiffChars: 3,
      nudgeSent: 0,
      notifyDeleted: 1,
      notifyEdited: 1,
      notifyBulkDelete: 1,
      notifyProfileChange: 1,
      notifySelfDeleted: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return getUserById(userId);
}

export async function upsertBusinessConnection(conn, fallbackLang = 'ru') {
  const userId = conn.user.id;
  const userChatId = conn.user_chat_id ?? userId;
  const isEnabled = conn.is_enabled ? 1 : 0;
  const now = Math.floor(Date.now() / 1000);

  const existing = await getUserById(userId);
  if (existing) {
    await db
      .update(users)
      .set({
        userChatId,
        businessConnectionId: conn.id,
        isEnabled,
        updatedAt: now,
      })
      .where(eq(users.userId, userId))
      .run();
    return getUserById(userId);
  }

  await db
    .insert(users)
    .values({
      userId,
      userChatId,
      businessConnectionId: conn.id,
      isEnabled,
      lang: fallbackLang,
      plan: 'free',
      subscriptionStartedAt: null,
      subscriptionUntil: null,
      expiryRemindedUntil: null,
      trialUsed: 0,
      referredBy: null,
      referralRewarded: 0,
      minEditDiffChars: 3,
      nudgeSent: 0,
      notifyDeleted: 1,
      notifyEdited: 1,
      notifyBulkDelete: 1,
      notifyProfileChange: 1,
      notifySelfDeleted: 0,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return getUserById(userId);
}

export async function grantProDays(userId, days, { markTrialUsed = false } = {}) {
  const user = await getUserById(userId);
  if (!user) return null;
  const now = Math.floor(Date.now() / 1000);
  const hasActive = user.subscriptionUntil && user.subscriptionUntil > now;
  const baseUntil = hasActive ? user.subscriptionUntil : now;
  const newUntil = baseUntil + Math.max(1, Number(days) || 0) * 86400;
  const patch = {
    plan: 'pro',
    subscriptionStartedAt: hasActive && user.subscriptionStartedAt ? user.subscriptionStartedAt : now,
    subscriptionUntil: newUntil,
    expiryRemindedUntil: null,
    updatedAt: now,
  };
  if (markTrialUsed) {
    patch.trialUsed = 1;
    await markTrialClaimed(userId);
  }
  await db.update(users).set(patch).where(eq(users.userId, userId)).run();
  return getUserById(userId);
}

export async function revokePro(userId) {
  const user = await getUserById(userId);
  if (!user) return null;
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({
      plan: 'free',
      subscriptionUntil: now - 1,
      expiryRemindedUntil: null,
      updatedAt: now,
    })
    .where(eq(users.userId, userId))
    .run();
  return getUserById(userId);
}

export async function getTrialClaim(userId) {
  return db.select().from(trialClaims).where(eq(trialClaims.userId, userId)).get();
}

export async function markTrialClaimed(userId) {
  const now = Math.floor(Date.now() / 1000);
  const existing = await getTrialClaim(userId);
  if (existing) {
    if (!existing.trialClaimedAt) {
      await db
        .update(trialClaims)
        .set({ trialClaimedAt: now })
        .where(eq(trialClaims.userId, userId))
        .run();
    }
    return;
  }
  await db
    .insert(trialClaims)
    .values({ userId, trialClaimedAt: now, referralUsedAt: null })
    .run();
}

export async function markReferralUsed(userId) {
  const now = Math.floor(Date.now() / 1000);
  const existing = await getTrialClaim(userId);
  if (existing) {
    if (!existing.referralUsedAt) {
      await db
        .update(trialClaims)
        .set({ referralUsedAt: now })
        .where(eq(trialClaims.userId, userId))
        .run();
    }
    return;
  }
  await db
    .insert(trialClaims)
    .values({ userId, trialClaimedAt: null, referralUsedAt: now })
    .run();
}

export async function recordPayment({ userId, planId, starsAmount, days, chargeId }) {
  const safeChargeId = String(chargeId || '').trim();
  if (safeChargeId) {
    const existing = await db
      .select()
      .from(payments)
      .where(eq(payments.chargeId, safeChargeId))
      .get();
    if (existing) {
      return { duplicate: true, payment: existing };
    }
  }
  const now = Math.floor(Date.now() / 1000);
  try {
    await db
      .insert(payments)
      .values({
        userId,
        planId,
        starsAmount: Number(starsAmount) || 0,
        days: Number(days) || 0,
        chargeId: safeChargeId || `local_${userId}_${now}_${Math.random().toString(36).slice(2, 8)}`,
        paidAt: now,
      })
      .run();
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    if (safeChargeId && (msg.includes('unique') || msg.includes('constraint'))) {
      return { duplicate: true };
    }
    throw err;
  }
  return { duplicate: false };
}

export async function getBotState(key) {
  const row = await db.select().from(botState).where(eq(botState.key, key)).get();
  return row ? row.value : null;
}

export async function setBotState(key, value) {
  const now = Math.floor(Date.now() / 1000);
  const existing = await db.select().from(botState).where(eq(botState.key, key)).get();
  if (existing) {
    await db
      .update(botState)
      .set({ value: String(value ?? ''), updatedAt: now })
      .where(eq(botState.key, key))
      .run();
    return;
  }
  await db
    .insert(botState)
    .values({ key, value: String(value ?? ''), updatedAt: now })
    .run();
}

export async function getAdminStats(period = 'all') {
  const now = Math.floor(Date.now() / 1000);
  const cutoffMap = {
    '24h': now - 86400,
    '7d': now - 7 * 86400,
    '30d': now - 30 * 86400,
    all: 0,
  };
  const since = cutoffMap[period] ?? 0;

  const [userAgg, paymentAgg, msgAgg] = await Promise.all([
    db
      .select({
        totalUsers: sql`COUNT(*)`,
        newUsers: sql`SUM(CASE WHEN COALESCE(${users.createdAt}, 0) >= ${since} THEN 1 ELSE 0 END)`,
        connectedUsers: sql`SUM(CASE WHEN ${users.businessConnectionId} IS NOT NULL AND ${users.isEnabled} = 1 THEN 1 ELSE 0 END)`,
        activeProUsers: sql`SUM(CASE WHEN ${users.plan} = 'pro' AND (${users.subscriptionUntil} IS NULL OR ${users.subscriptionUntil} > ${now}) THEN 1 ELSE 0 END)`,
        expiredUsers: sql`SUM(CASE WHEN NOT (${users.plan} = 'pro' AND (${users.subscriptionUntil} IS NULL OR ${users.subscriptionUntil} > ${now})) AND COALESCE(${users.trialUsed}, 0) = 1 THEN 1 ELSE 0 END)`,
        referredUsers: sql`SUM(CASE WHEN ${users.referredBy} IS NOT NULL THEN 1 ELSE 0 END)`,
        rewardedReferrals: sql`SUM(CASE WHEN COALESCE(${users.referralRewarded}, 0) = 1 THEN 1 ELSE 0 END)`,
      })
      .from(users)
      .get(),
    db
      .select({
        paymentCount: sql`SUM(CASE WHEN COALESCE(${payments.paidAt}, 0) >= ${since} THEN 1 ELSE 0 END)`,
        totalStars: sql`SUM(CASE WHEN COALESCE(${payments.paidAt}, 0) >= ${since} THEN COALESCE(${payments.starsAmount}, 0) ELSE 0 END)`,
        plan1mCount: sql`SUM(CASE WHEN COALESCE(${payments.paidAt}, 0) >= ${since} AND ${payments.planId} = 'pro_1m' THEN 1 ELSE 0 END)`,
        plan6mCount: sql`SUM(CASE WHEN COALESCE(${payments.paidAt}, 0) >= ${since} AND ${payments.planId} = 'pro_6m' THEN 1 ELSE 0 END)`,
        uniqueBuyers: sql`COUNT(DISTINCT CASE WHEN COALESCE(${payments.paidAt}, 0) >= ${since} THEN ${payments.userId} END)`,
        totalUniqueBuyers: sql`COUNT(DISTINCT ${payments.userId})`,
      })
      .from(payments)
      .get(),
    db
      .select({
        totalMessages: sql`COUNT(*)`,
        deletedMessages: sql`SUM(CASE WHEN COALESCE(${messages.isDeleted}, 0) = 1 THEN 1 ELSE 0 END)`,
      })
      .from(messages)
      .get(),
  ]);

  return {
    totalUsers: Number(userAgg?.totalUsers) || 0,
    newUsers: Number(userAgg?.newUsers) || 0,
    connectedUsers: Number(userAgg?.connectedUsers) || 0,
    activeProUsers: Number(userAgg?.activeProUsers) || 0,
    expiredUsers: Number(userAgg?.expiredUsers) || 0,
    referredUsers: Number(userAgg?.referredUsers) || 0,
    rewardedReferrals: Number(userAgg?.rewardedReferrals) || 0,
    paymentCount: Number(paymentAgg?.paymentCount) || 0,
    uniqueBuyers: Number(paymentAgg?.uniqueBuyers) || 0,
    totalUniqueBuyers: Number(paymentAgg?.totalUniqueBuyers) || 0,
    totalStars: Number(paymentAgg?.totalStars) || 0,
    plan1mCount: Number(paymentAgg?.plan1mCount) || 0,
    plan6mCount: Number(paymentAgg?.plan6mCount) || 0,
    totalMessages: Number(msgAgg?.totalMessages) || 0,
    deletedMessages: Number(msgAgg?.deletedMessages) || 0,
  };
}

export async function getAdminUserSummary(userId) {
  const [msgAgg, payAgg] = await Promise.all([
    db
      .select({
        msgCount: sql`COUNT(*)`,
        delCount: sql`SUM(CASE WHEN COALESCE(${messages.isDeleted}, 0) = 1 THEN 1 ELSE 0 END)`,
      })
      .from(messages)
      .where(eq(messages.ownerUserId, userId))
      .get(),
    db
      .select({
        payCount: sql`COUNT(*)`,
        payStars: sql`SUM(COALESCE(${payments.starsAmount}, 0))`,
      })
      .from(payments)
      .where(eq(payments.userId, userId))
      .get(),
  ]);
  return {
    msgCount: Number(msgAgg?.msgCount) || 0,
    delCount: Number(msgAgg?.delCount) || 0,
    payCount: Number(payAgg?.payCount) || 0,
    payStars: Number(payAgg?.payStars) || 0,
  };
}

export async function getAdminReferrerStats(referrerId) {
  const id = Number(referrerId);
  const referredRows = await db
    .select()
    .from(users)
    .where(eq(users.referredBy, id))
    .all();

  if (!referredRows.length) {
    return {
      totalStarts: 0,
      connectedUsers: 0,
      rewardedReferrals: 0,
      activeProUsers: 0,
      paymentCount: 0,
      uniqueBuyers: 0,
      totalStars: 0,
      plan1mCount: 0,
      plan6mCount: 0,
    };
  }

  const referredIds = new Set(referredRows.map((u) => Number(u.userId)));
  const allPayments = await db.select().from(payments).all();
  const matchedPayments = allPayments.filter((p) => referredIds.has(Number(p.userId)));

  const buyerIds = new Set();
  let totalStars = 0;
  let plan1mCount = 0;
  let plan6mCount = 0;

  for (const p of matchedPayments) {
    buyerIds.add(Number(p.userId));
    totalStars += Number(p.starsAmount) || 0;
    if (p.planId === 'pro_1m') plan1mCount += 1;
    if (p.planId === 'pro_6m') plan6mCount += 1;
  }

  return {
    totalStarts: referredRows.length,
    connectedUsers: referredRows.filter((u) => u.businessConnectionId && u.isEnabled === 1).length,
    rewardedReferrals: referredRows.filter((u) => Number(u.referralRewarded) === 1).length,
    activeProUsers: referredRows.filter((u) => isProActive(u)).length,
    paymentCount: matchedPayments.length,
    uniqueBuyers: buyerIds.size,
    totalStars,
    plan1mCount,
    plan6mCount,
  };
}

export async function markExpiryReminded(userId, untilTs) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({ expiryRemindedUntil: untilTs, updatedAt: now })
    .where(eq(users.userId, userId))
    .run();
}

export async function findUsersDueForExpiryReminder(windowSec = BOT_CONFIG.expiryReminderSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const upper = now + windowSec;
  const rows = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.plan, 'pro'),
        sql`${users.subscriptionUntil} > ${now}`,
        sql`${users.subscriptionUntil} <= ${upper}`
      )
    )
    .all();
  return rows.filter((u) => u.expiryRemindedUntil !== u.subscriptionUntil);
}

/**
 * Awards referral bonus once per invited user, strictly after they connect their account.
 */
export async function grantReferralRewardIfEligible(connectedUser) {
  if (!connectedUser || !connectedUser.referredBy || connectedUser.referralRewarded) {
    return null;
  }
  if (connectedUser.referredBy === connectedUser.userId) {
    return null;
  }
  const claim = await getTrialClaim(connectedUser.userId);
  if (claim?.referralUsedAt) {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  await markReferralUsed(connectedUser.userId);
  await db
    .update(users)
    .set({ referralRewarded: 1, updatedAt: now })
    .where(eq(users.userId, connectedUser.userId))
    .run();

  const referrer = await getUserById(connectedUser.referredBy);
  if (!referrer) return null;

  return grantProDays(referrer.userId, BOT_CONFIG.referralBonusDays);
}

export async function disableUser(userId) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({ isEnabled: 0, updatedAt: now })
    .where(eq(users.userId, userId))
    .run();
}

export async function markNudgeSent(userId) {
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({ nudgeSent: 1, updatedAt: now })
    .where(eq(users.userId, userId))
    .run();
}

const SETTING_FIELDS = [
  'notifyDeleted',
  'notifyEdited',
  'notifyBulkDelete',
  'notifyProfileChange',
  'notifySelfDeleted',
];

export async function toggleUserSetting(userId, fieldKey) {
  if (!SETTING_FIELDS.includes(fieldKey)) return null;
  const user = await getUserById(userId);
  if (!user) return null;
  const defaultVal = fieldKey === 'notifySelfDeleted' ? 0 : 1;
  const currentVal = user[fieldKey] === undefined || user[fieldKey] === null ? defaultVal : user[fieldKey] === 0 ? 0 : 1;
  const nextVal = currentVal === 1 ? 0 : 1;
  const now = Math.floor(Date.now() / 1000);
  await db
    .update(users)
    .set({ [fieldKey]: nextVal, updatedAt: now })
    .where(eq(users.userId, userId))
    .run();
  return getUserById(userId);
}

export async function upsertAndDetectProfileChange(ownerUserId, fromUser) {
  if (!fromUser?.id || fromUser.id === ownerUserId) return null;
  const firstName = fromUser.first_name || '';
  const lastName = fromUser.last_name || '';
  const username = fromUser.username || '';
  const now = Math.floor(Date.now() / 1000);

  const existing = await db
    .select()
    .from(contactProfiles)
    .where(
      and(
        eq(contactProfiles.ownerUserId, ownerUserId),
        eq(contactProfiles.contactUserId, fromUser.id)
      )
    )
    .get();

  if (!existing) {
    await db
      .insert(contactProfiles)
      .values({
        ownerUserId,
        contactUserId: fromUser.id,
        firstName,
        lastName,
        username,
        updatedAt: now,
      })
      .run();
    return null;
  }

  const oldFirst = existing.firstName || '';
  const oldLast = existing.lastName || '';
  const oldUser = existing.username || '';

  const nameChanged = oldFirst !== firstName || oldLast !== lastName;
  const usernameChanged = oldUser !== username;

  if (!nameChanged && !usernameChanged) return null;

  await db
    .update(contactProfiles)
    .set({ firstName, lastName, username, updatedAt: now })
    .where(eq(contactProfiles.id, existing.id))
    .run();

  return {
    oldProfile: { firstName: oldFirst, lastName: oldLast, username: oldUser },
    newProfile: { firstName, lastName, username },
    nameChanged,
    usernameChanged,
  };
}

export async function getMessageStrict(businessConnectionId, chatId, messageId) {
  return db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.businessConnectionId, businessConnectionId),
        eq(messages.chatId, chatId),
        eq(messages.messageId, messageId)
      )
    )
    .get();
}

export async function isVipChat(ownerUserId, chatId) {
  const row = await db
    .select()
    .from(vipChats)
    .where(and(eq(vipChats.ownerUserId, ownerUserId), eq(vipChats.chatId, chatId)))
    .get();
  return Boolean(row);
}

export async function listVipChats(ownerUserId) {
  return db
    .select()
    .from(vipChats)
    .where(eq(vipChats.ownerUserId, ownerUserId))
    .orderBy(desc(vipChats.createdAt))
    .all();
}

export async function addVipChat(ownerUserId, chatId, label = null) {
  const existing = await db
    .select()
    .from(vipChats)
    .where(and(eq(vipChats.ownerUserId, ownerUserId), eq(vipChats.chatId, chatId)))
    .get();
  if (existing) {
    if (label) {
      await db
        .update(vipChats)
        .set({ label })
        .where(and(eq(vipChats.ownerUserId, ownerUserId), eq(vipChats.chatId, chatId)))
        .run();
    }
    return existing;
  }
  const now = Math.floor(Date.now() / 1000);
  await db
    .insert(vipChats)
    .values({
      ownerUserId,
      chatId,
      label,
      createdAt: now,
    })
    .run();
  return db
    .select()
    .from(vipChats)
    .where(and(eq(vipChats.ownerUserId, ownerUserId), eq(vipChats.chatId, chatId)))
    .get();
}

export async function removeVipChat(ownerUserId, chatId) {
  await db
    .delete(vipChats)
    .where(and(eq(vipChats.ownerUserId, ownerUserId), eq(vipChats.chatId, chatId)))
    .run();
}

export async function deleteAllUserData(userId) {
  if (typeof api.__deleteUserMedia === 'function') {
    api.__deleteUserMedia(userId);
  }
  await db.delete(messages).where(eq(messages.ownerUserId, userId)).run();
  await db.delete(vipChats).where(eq(vipChats.ownerUserId, userId)).run();
  await db.delete(contactProfiles).where(eq(contactProfiles.ownerUserId, userId)).run();
}

export async function deleteChatData(ownerUserId, chatId) {
  const rows = await db
    .select({ id: messages.id, localMediaPath: messages.localMediaPath })
    .from(messages)
    .where(and(eq(messages.ownerUserId, ownerUserId), eq(messages.chatId, chatId)))
    .all();

  if (typeof api.__deleteMediaFile === 'function') {
    for (const row of rows || []) {
      if (row.localMediaPath) {
        api.__deleteMediaFile(row.localMediaPath);
      }
    }
  }

  await db
    .delete(messages)
    .where(and(eq(messages.ownerUserId, ownerUserId), eq(messages.chatId, chatId)))
    .run();

  await db
    .delete(contactProfiles)
    .where(and(eq(contactProfiles.ownerUserId, ownerUserId), eq(contactProfiles.contactUserId, chatId)))
    .run();

  return { deletedMessages: (rows || []).length };
}

export async function getDeletionStats(ownerUserId, days = 7) {
  const since = Math.floor(Date.now() / 1000) - days * 86400;
  const rawRows = await db
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.ownerUserId, ownerUserId),
        eq(messages.isDeleted, 1),
        sql`${messages.timestamp} >= ${since}`
      )
    )
    .all();

  // Exclude owner's own deleted messages from deletion stats / top deleters
  const rows = (rawRows || []).filter(
    (r) => r.senderId === null || r.senderId === undefined || Number(r.senderId) !== Number(ownerUserId)
  );

  if (rows.length === 0) {
    return {
      total: 0,
      topSenders: [],
      avgLifetimeSec: 0,
      peakHourUtc: null,
    };
  }

  const bySender = new Map();
  const byHour = new Array(24).fill(0);
  let lifeSum = 0;
  let lifeCount = 0;

  for (const r of rows) {
    const key = r.senderId ?? r.senderName ?? 'unknown';
    const current = bySender.get(key) || { name: r.senderName || 'User', count: 0 };
    current.count += 1;
    if (r.senderName) current.name = r.senderName;
    bySender.set(key, current);

    const tsForHour = r.deletedAt || r.timestamp;
    const hour = new Date(tsForHour * 1000).getUTCHours();
    byHour[hour] += 1;

    if (r.deletedAt && r.deletedAt >= r.timestamp) {
      lifeSum += r.deletedAt - r.timestamp;
      lifeCount += 1;
    }
  }

  const topSenders = Array.from(bySender.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  let peakHourUtc = 0;
  let peakCount = -1;
  for (let h = 0; h < 24; h++) {
    if (byHour[h] > peakCount) {
      peakCount = byHour[h];
      peakHourUtc = h;
    }
  }

  return {
    total: rows.length,
    topSenders,
    avgLifetimeSec: lifeCount > 0 ? Math.round(lifeSum / lifeCount) : 0,
    peakHourUtc,
  };
}
