import { BOT_CONFIG } from './config.js';
import { formatDateShort, isProActive } from './db_helpers.js';

export function isAdmin(userId) {
  const id = Number(userId);
  return Array.isArray(BOT_CONFIG.adminUserIds) && BOT_CONFIG.adminUserIds.includes(id);
}

export function buildAdminKeyboard(activePeriod = 'all') {
  const mark = (key, label) => (activePeriod === key ? `• ${label}` : label);
  const rows = [];
  if (BOT_CONFIG.miniAppUrl) {
    const dashboardUrl = `${BOT_CONFIG.miniAppUrl.replace(/\/$/, '')}/admin`;
    rows.push([{ text: '📊 Открыть дашборд', web_app: { url: dashboardUrl } }]);
  }
  rows.push([
    { text: mark('24h', '24 ч'), callback_data: 'adm:24h' },
    { text: mark('7d', '7 д'), callback_data: 'adm:7d' },
    { text: mark('30d', '30 д'), callback_data: 'adm:30d' },
    { text: mark('all', 'Всё'), callback_data: 'adm:all' },
  ]);
  rows.push([
    { text: '🔄 Обновить', callback_data: `adm:${activePeriod}` },
  ]);
  return { inline_keyboard: rows };
}

function pct(part, total) {
  if (!total) return '0%';
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function fmtUsd(stars, rate) {
  return `$${(stars * rate).toFixed(2)}`;
}

export function buildAdminStatsText(stats, period = 'all') {
  const periodLabels = {
    '24h': '24 часа',
    '7d': '7 дней',
    '30d': '30 дней',
    all: 'всё время',
  };
  const label = periodLabels[period] || 'всё время';

  return (
    `🛠 <b>Админ-панель (${label})</b>\n\n` +
    `<b>Воронка пользователей</b>\n` +
    `• Всего /start: <b>${stats.totalUsers}</b> (новых за период: <b>${stats.newUsers}</b>)\n` +
    `• Подключили бота: <b>${stats.connectedUsers}</b> (${pct(stats.connectedUsers, stats.totalUsers)})\n` +
    `• Активный Pro: <b>${stats.activeProUsers}</b>\n` +
    `• Истёк триал / Pro: <b>${stats.expiredUsers}</b>\n\n` +
    `<b>Деньги (Telegram Stars)</b>\n` +
    `• Покупок за период: <b>${stats.paymentCount}</b> (уник. покупателей: <b>${stats.uniqueBuyers}</b>)\n` +
    `• Выручка: <b>${stats.totalStars} ⭐</b>\n` +
    `  └ 1 мес (129 ⭐): <b>${stats.plan1mCount}</b> · 6 мес (449 ⭐): <b>${stats.plan6mCount}</b>\n` +
    `• Оценка в $: <b>${fmtUsd(stats.totalStars, 0.013)}</b> вывод / <b>${fmtUsd(stats.totalStars, 0.02)}</b> Ads\n` +
    `• Конверсия в покупку: <b>${pct(stats.totalUniqueBuyers, stats.connectedUsers)}</b> от подключивших\n\n` +
    `<b>Рефералы и активность</b>\n` +
    `• Пришли по ref: <b>${stats.referredUsers}</b> · подключили: <b>${stats.rewardedReferrals}</b>\n` +
    `• Бонусных дней выдано: <b>${stats.rewardedReferrals * BOT_CONFIG.referralBonusDays}</b>\n` +
    `• Сообщений в базе: <b>${stats.totalMessages}</b> (удалений: <b>${stats.deletedMessages}</b>)\n\n` +
    `<i>Команды:</i>\n` +
    `<code>/admin user &lt;id&gt;</code> — карточка\n` +
    `<code>/admin ref &lt;id&gt;</code> — отчёт по партнёру\n` +
    `<code>/admin grant &lt;id&gt; &lt;days&gt;</code> — выдать Pro\n` +
    `<code>/admin revoke &lt;id&gt;</code> — снять Pro`
  );
}

export function buildAdminUserCard(user, summary) {
  if (!user) {
    return '⚠️ Пользователь не найден в таблице <code>users</code>.';
  }
  const pro = isProActive(user);
  const statusLine = pro
    ? `💎 Pro (до <b>${user.subscriptionUntil ? formatDateShort(user.subscriptionUntil) : '∞'}</b>)`
    : user.trialUsed
      ? '🔒 Истёк (paywall)'
      : '⚪ Free (триал не использован)';
  const connLine = user.businessConnectionId
    ? user.isEnabled
      ? '✅ Подключён'
      : '⛔ Отключён'
    : '⚠️ Не подключён';

  return (
    `👤 <b>Пользователь <code>${user.userId}</code></b>\n\n` +
    `• Статус: ${connLine}\n` +
    `• Тариф: ${statusLine}\n` +
    `• Язык: <code>${user.lang}</code>\n` +
    `• Реферал от: ${user.referredBy ? `<code>${user.referredBy}</code>` : '—'}\n` +
    `• Регистрация: <b>${formatDateShort(user.createdAt)}</b>\n` +
    `• Сообщений в архиве: <b>${summary.msgCount}</b> (удалений: <b>${summary.delCount}</b>)\n` +
    `• Оплат Stars: <b>${summary.payCount}</b> на сумму <b>${summary.payStars} ⭐</b>`
  );
}

export function buildDailyDigestText(stats) {
  return (
    `📊 <b>Дневная сводка Попался</b>\n\n` +
    `• Новых /start за 24 ч: <b>${stats.newUsers}</b> (всего: <b>${stats.totalUsers}</b>)\n` +
    `• Подключений всего: <b>${stats.connectedUsers}</b>\n` +
    `• Купили Pro за 24 ч: <b>${stats.uniqueBuyers} чел.</b> (${stats.paymentCount} оплат)\n` +
    `• Выручка за 24 ч: <b>${stats.totalStars} ⭐</b> (≈ <b>${fmtUsd(stats.totalStars, 0.013)}</b> вывод / <b>${fmtUsd(stats.totalStars, 0.02)}</b> Ads)\n` +
    `• Активный Pro сейчас: <b>${stats.activeProUsers}</b>\n` +
    `• Удалений в базе: <b>${stats.deletedMessages}</b>`
  );
}

export function buildAdminReferrerCard(referrerId, referrerUser, stats) {
  const refLink = `https://t.me/${BOT_CONFIG.username}?start=ref_${referrerId}`;
  const netUsd = stats.totalStars * 0.013;
  const revshareUsd = netUsd * 0.15;
  const startsUah = stats.totalStarts * 3;
  const statusLine = referrerUser
    ? referrerUser.businessConnectionId && referrerUser.isEnabled
      ? '✅ есть в базе (подключён)'
      : '⚪ есть в базе (не подключён)'
    : '⚠️ не запускал бота';

  return (
    `🤝 <b>Партнёр <code>${referrerId}</code></b>\n` +
    `• Ссылка: <code>${refLink}</code>\n` +
    `• Статус: ${statusLine}\n\n` +
    `<b>Воронка по ссылке</b>\n` +
    `• Уникальных /start: <b>${stats.totalStarts}</b>\n` +
    `• Подключили бота: <b>${stats.connectedUsers}</b> (${pct(stats.connectedUsers, stats.totalStarts)})\n` +
    `• Зачтено рефералов (+5 дн.): <b>${stats.rewardedReferrals}</b>\n` +
    `• Активный Pro сейчас: <b>${stats.activeProUsers}</b>\n\n` +
    `<b>Оплаты (Telegram Stars)</b>\n` +
    `• Покупок: <b>${stats.paymentCount}</b> (уник. покупателей: <b>${stats.uniqueBuyers}</b>)\n` +
    `• Выручка: <b>${stats.totalStars} ⭐</b>\n` +
    `  └ 1 мес (129 ⭐): <b>${stats.plan1mCount}</b> · 6 мес (449 ⭐): <b>${stats.plan6mCount}</b>\n` +
    `• Чистыми (Fragment, ~$0.013/⭐): <b>$${netUsd.toFixed(2)}</b>\n\n` +
    `<b>Расчёт выплаты (ориентир)</b>\n` +
    `• За /start (× 3 грн): <b>${startsUah} грн</b>\n` +
    `• 15% с чистой выручки: <b>$${revshareUsd.toFixed(2)}</b>`
  );
}
