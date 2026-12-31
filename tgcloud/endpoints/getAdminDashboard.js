import { db } from 'sdk';
import { users, payments, messages } from '../schema.js';
import { isAdmin } from '../lib/admin.js';
import { isProActive } from '../lib/db_helpers.js';
import { sql } from 'sdk/db';

const FRAGMENT_RATE = 0.013;
const ADS_RATE = 0.02;
const REVSHARE_RATE = 0.15;
const START_FEE_UAH = 3;

function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function toDayKey(unixSec) {
  const d = new Date(Number(unixSec) * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toDayLabel(dayKey) {
  const [, m, d] = dayKey.split('-');
  return `${d}.${m}`;
}

export default async function (payload, context) {
  const tgUser = context?.initData?.user;
  if (!tgUser?.id || !isAdmin(tgUser.id)) {
    return { ok: false, status: 403, error: 'Forbidden' };
  }

  const rawPeriod = String(payload?.period || '30d').toLowerCase();
  const period = ['24h', '7d', '30d', 'all'].includes(rawPeriod) ? rawPeriod : '30d';

  const now = Math.floor(Date.now() / 1000);
  const cutoffMap = {
    '24h': now - 86400,
    '7d': now - 7 * 86400,
    '30d': now - 30 * 86400,
    all: 0,
  };
  const since = cutoffMap[period];

  const [allUsers, allPayments, msgStats, activatedUsersRows] = await Promise.all([
    db.select().from(users).all(),
    db.select().from(payments).all(),
    db
      .select({
        totalMessages: sql`COUNT(*)`,
        deletedMessages: sql`SUM(CASE WHEN COALESCE(${messages.isDeleted}, 0) = 1 THEN 1 ELSE 0 END)`,
        editedMessages: sql`SUM(CASE WHEN COALESCE(${messages.editedCount}, 0) > 0 THEN 1 ELSE 0 END)`,
      })
      .from(messages)
      .get(),
    db
      .select({
        ownerUserId: messages.ownerUserId,
      })
      .from(messages)
      .where(sql`COALESCE(${messages.isDeleted}, 0) = 1`)
      .all(),
  ]);

  const activatedSet = new Set(activatedUsersRows.map((r) => Number(r.ownerUserId)));
  const paidUserSetAll = new Set(allPayments.map((p) => Number(p.userId)));

  const totalUsers = allUsers.length;
  const newUsers = allUsers.filter((u) => (Number(u.createdAt) || 0) >= since).length;
  const everConnectedUsers = allUsers.filter((u) => Boolean(u.businessConnectionId));
  const activeConnectedUsers = allUsers.filter(
    (u) => Boolean(u.businessConnectionId) && Number(u.isEnabled) === 1
  );
  const disconnectedUsers = everConnectedUsers.filter((u) => Number(u.isEnabled) !== 1);

  const activeProUsers = allUsers.filter((u) => isProActive(u));
  const paidActivePro = activeProUsers.filter((u) => paidUserSetAll.has(Number(u.userId))).length;
  const trialActivePro = activeProUsers.length - paidActivePro;
  const expiredUsers = allUsers.filter(
    (u) => !isProActive(u) && Number(u.trialUsed) === 1
  ).length;

  const periodPayments = allPayments.filter((p) => (Number(p.paidAt) || 0) >= since);
  const periodBuyerIds = new Set(periodPayments.map((p) => Number(p.userId)));
  let totalStars = 0;
  let plan1mCount = 0;
  let plan6mCount = 0;
  for (const p of periodPayments) {
    totalStars += Number(p.starsAmount) || 0;
    if (p.planId === 'pro_1m') plan1mCount += 1;
    if (p.planId === 'pro_6m') plan6mCount += 1;
  }

  const everConnectedCount = everConnectedUsers.length;
  const activeConnectedCount = activeConnectedUsers.length;
  const activatedCount = everConnectedUsers.filter((u) => activatedSet.has(Number(u.userId))).length;

  // Daily series (7 days for '7d'/'24h', 14 days for '30d'/'all')
  const daysBack = period === '24h' || period === '7d' ? 7 : 14;
  const seriesMap = new Map();
  const seriesKeys = [];
  for (let i = daysBack - 1; i >= 0; i -= 1) {
    const key = toDayKey(now - i * 86400);
    seriesKeys.push(key);
    seriesMap.set(key, {
      date: key,
      label: toDayLabel(key),
      starts: 0,
      connected: 0,
      payments: 0,
      stars: 0,
    });
  }

  for (const u of allUsers) {
    const key = toDayKey(Number(u.createdAt) || now);
    const bucket = seriesMap.get(key);
    if (bucket) {
      bucket.starts += 1;
      if (u.businessConnectionId) bucket.connected += 1;
    }
  }
  for (const p of allPayments) {
    const key = toDayKey(Number(p.paidAt) || now);
    const bucket = seriesMap.get(key);
    if (bucket) {
      bucket.payments += 1;
      bucket.stars += Number(p.starsAmount) || 0;
    }
  }

  // Referrer / partner breakdown (all time, so payout calculations are always accurate)
  const paymentsByUser = new Map();
  for (const p of allPayments) {
    const uid = Number(p.userId);
    const list = paymentsByUser.get(uid) || [];
    list.push(p);
    paymentsByUser.set(uid, list);
  }

  const refBuckets = new Map();
  for (const u of allUsers) {
    const refId = u.referredBy ? String(u.referredBy) : 'organic';
    if (!refBuckets.has(refId)) {
      refBuckets.set(refId, {
        id: refId,
        label: refId === 'organic' ? 'Органика / без ref' : `ref_${refId}`,
        isPartner: refId !== 'organic',
        starts: 0,
        connected: 0,
        activeConnected: 0,
        activePro: 0,
        rewarded: 0,
        payments: 0,
        buyersSet: new Set(),
        stars: 0,
      });
    }
    const b = refBuckets.get(refId);
    b.starts += 1;
    if (u.businessConnectionId) b.connected += 1;
    if (u.businessConnectionId && Number(u.isEnabled) === 1) b.activeConnected += 1;
    if (isProActive(u)) b.activePro += 1;
    if (Number(u.referralRewarded) === 1) b.rewarded += 1;

    const uPays = paymentsByUser.get(Number(u.userId)) || [];
    if (uPays.length) {
      b.buyersSet.add(Number(u.userId));
      for (const p of uPays) {
        b.payments += 1;
        b.stars += Number(p.starsAmount) || 0;
      }
    }
  }

  const referrers = [...refBuckets.values()]
    .map((b) => {
      const netUsd = b.stars * FRAGMENT_RATE;
      return {
        id: b.id,
        label: b.label,
        isPartner: b.isPartner,
        starts: b.starts,
        connected: b.connected,
        activeConnected: b.activeConnected,
        connectRate: pct(b.connected, b.starts),
        activePro: b.activePro,
        rewarded: b.rewarded,
        payments: b.payments,
        buyers: b.buyersSet.size,
        stars: b.stars,
        netUsd: Number(netUsd.toFixed(2)),
        revshareUsd: b.isPartner ? Number((netUsd * REVSHARE_RATE).toFixed(2)) : 0,
        startsUah: b.isPartner ? b.starts * START_FEE_UAH : 0,
      };
    })
    .sort((a, b) => {
      if (a.isPartner !== b.isPartner) return a.isPartner ? -1 : 1;
      return b.starts - a.starts;
    });

  const recentPayments = [...allPayments]
    .sort((a, b) => (Number(b.paidAt) || 0) - (Number(a.paidAt) || 0))
    .slice(0, 10)
    .map((p) => ({
      userId: Number(p.userId),
      planId: p.planId,
      starsAmount: Number(p.starsAmount) || 0,
      paidAt: Number(p.paidAt) || 0,
    }));

  const fragmentUsd = Number((totalStars * FRAGMENT_RATE).toFixed(2));
  const adsUsd = Number((totalStars * ADS_RATE).toFixed(2));

  return {
    ok: true,
    period,
    generatedAt: now,
    kpi: {
      totalUsers,
      newUsers,
      activeConnected: activeConnectedCount,
      everConnected: everConnectedCount,
      disconnectedUsers: disconnectedUsers.length,
      connectRate: pct(everConnectedCount, totalUsers),
      activeConnectRate: pct(activeConnectedCount, totalUsers),
      activePro: activeProUsers.length,
      paidActivePro,
      trialActivePro,
      expiredUsers,
      paymentCount: periodPayments.length,
      uniqueBuyers: periodBuyerIds.size,
      totalUniqueBuyers: paidUserSetAll.size,
      totalStars,
      plan1mCount,
      plan6mCount,
      fragmentUsd,
      adsUsd,
      trialToPaidRate: pct(paidUserSetAll.size, everConnectedCount),
      totalMessages: Number(msgStats?.totalMessages) || 0,
      deletedMessages: Number(msgStats?.deletedMessages) || 0,
      editedMessages: Number(msgStats?.editedMessages) || 0,
    },
    funnel: [
      { key: 'start', label: 'Всего /start', count: totalUsers, pct: 100 },
      {
        key: 'connected',
        label: 'Подключали бота',
        count: everConnectedCount,
        pct: pct(everConnectedCount, totalUsers),
      },
      {
        key: 'activated',
        label: 'Поймали ≥1 удаление',
        count: activatedCount,
        pct: pct(activatedCount, totalUsers),
      },
      {
        key: 'expired',
        label: 'Истёк триал / Pro',
        count: expiredUsers,
        pct: pct(expiredUsers, totalUsers),
      },
      {
        key: 'paid',
        label: 'Купили Pro',
        count: paidUserSetAll.size,
        pct: pct(paidUserSetAll.size, totalUsers),
      },
    ],
    dailySeries: seriesKeys.map((k) => seriesMap.get(k)),
    referrers,
    recentPayments,
  };
}
