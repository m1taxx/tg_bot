import { escapeHtml, formatDuration, formatHourUtc } from './format.js';
import { BOT_CONFIG } from './config.js';
import { isProActive, formatDateShort } from './db_helpers.js';

export function buildOnboardingKeyboard(strings, userId) {
  const connectUrl = userId
    ? `tg://user?id=${userId}`
    : `https://t.me/${BOT_CONFIG.username}`;

  return {
    inline_keyboard: [
      [
        { text: strings.btn_connect, url: connectUrl },
      ],
      [
        { text: strings.btn_video_guide, callback_data: 'nav:guide' },
      ],
      [
        { text: strings.btn_status, callback_data: 'nav:status' },
        { text: strings.btn_settings, callback_data: 'nav:settings' },
      ],
    ],
  };
}

export function buildMainKeyboard(strings) {
  const rows = [];
  if (BOT_CONFIG.miniAppUrl) {
    rows.push([
      { text: strings.btn_open_app, web_app: { url: BOT_CONFIG.miniAppUrl } },
    ]);
  }
  rows.push(
    [
      { text: strings.btn_status, callback_data: 'nav:status' },
      { text: strings.btn_stats, callback_data: 'nav:stats:7' },
    ],
    [
      { text: strings.btn_pro, callback_data: 'nav:pro' },
      { text: strings.btn_settings, callback_data: 'nav:settings' },
    ],
    [
      { text: strings.btn_lang, callback_data: 'nav:lang' },
    ]
  );
  return { inline_keyboard: rows };
}

export function buildPaywallKeyboard(strings) {
  return {
    inline_keyboard: [
      [
        { text: strings.btn_unlock_pro(BOT_CONFIG.plans.pro_1m.stars), callback_data: 'nav:pro' },
      ],
      [
        { text: strings.btn_invite_friend(BOT_CONFIG.referralBonusDays), callback_data: 'nav:ref' },
      ],
    ],
  };
}

export function buildExpiryReminderKeyboard(strings) {
  return {
    inline_keyboard: [
      [
        { text: strings.btn_renew_pro, callback_data: 'nav:pro' },
      ],
      [
        { text: strings.btn_invite_friend(BOT_CONFIG.referralBonusDays), callback_data: 'nav:ref' },
      ],
    ],
  };
}

export function buildSettingsKeyboard(user, strings) {
  const flag = (val) => (val === 0 ? '⬜' : '✅');
  return {
    inline_keyboard: [
      [
        { text: `${flag(user.notifyDeleted)} ${strings.set_deleted}`, callback_data: 'set:deleted' },
      ],
      [
        { text: `${flag(user.notifyEdited)} ${strings.set_edited}`, callback_data: 'set:edited' },
      ],
      [
        { text: `${flag(user.notifyBulkDelete)} ${strings.set_bulk}`, callback_data: 'set:bulk' },
      ],
      [
        { text: `${flag(user.notifyProfileChange)} ${strings.set_profile}`, callback_data: 'set:profile' },
      ],
      [
        { text: `${user.notifySelfDeleted === 1 ? '✅' : '⬜'} ${strings.set_self_deleted}`, callback_data: 'set:self_deleted' },
      ],
      [
        { text: strings.btn_lang, callback_data: 'nav:lang' },
        { text: strings.btn_status, callback_data: 'nav:status' },
      ],
    ],
  };
}

export function buildProText(user, strings) {
  const pro = isProActive(user);
  const untilStr = pro && user.subscriptionUntil ? formatDateShort(user.subscriptionUntil) : null;
  const refLink = `https://t.me/${BOT_CONFIG.username}?start=ref_${user.userId}`;
  return strings.pro_page(pro, untilStr, refLink, BOT_CONFIG.referralBonusDays);
}

export function buildProKeyboard(strings) {
  const p1 = BOT_CONFIG.plans.pro_1m;
  const p6 = BOT_CONFIG.plans.pro_6m;
  return {
    inline_keyboard: [
      [
        { text: strings.btn_buy_1m(p1.stars), callback_data: 'buy:pro_1m' },
      ],
      [
        { text: strings.btn_buy_6m(p6.stars), callback_data: 'buy:pro_6m' },
      ],
      [
        { text: strings.btn_status, callback_data: 'nav:status' },
      ],
    ],
  };
}

export function buildStatsText(stats, days, strings) {
  if (!stats || stats.total === 0) {
    return strings.stats_empty;
  }
  const periodLabel = days === 30 ? strings.stats_month : strings.stats_week;
  const lines = [
    strings.stats_header(periodLabel, stats.total),
    strings.stats_top_title,
  ];
  stats.topSenders.forEach((s, idx) => {
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉';
    lines.push(`${medal} ${escapeHtml(s.name)} — <b>${s.count}</b>`);
  });
  lines.push(strings.stats_avg_life(formatDuration(stats.avgLifetimeSec, strings)));
  if (stats.peakHourUtc !== null) {
    lines.push(strings.stats_peak_hour(formatHourUtc(stats.peakHourUtc)));
  }
  return lines.join('\n');
}

export function buildStatsKeyboard(strings) {
  return {
    inline_keyboard: [
      [
        { text: strings.period_btn_week, callback_data: 'nav:stats:7' },
        { text: strings.period_btn_month, callback_data: 'nav:stats:30' },
      ],
      [
        { text: strings.btn_status, callback_data: 'nav:status' },
      ],
    ],
  };
}

export function buildStatusText(user, vipCount, strings) {
  let stateText = strings.status_not_connected;
  if (user.businessConnectionId) {
    stateText = user.isEnabled ? strings.status_active : strings.status_disabled;
  }
  const pro = isProActive(user);
  const planLabel = pro
    ? user.subscriptionUntil
      ? `pro (до ${formatDateShort(user.subscriptionUntil)})`
      : 'pro'
    : 'free';
  return (
    `${strings.status_title}\n\n` +
    strings.status_body(stateText, planLabel, vipCount, user.minEditDiffChars || 3)
  );
}
