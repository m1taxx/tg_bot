import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { users } from '../schema.js';
import {
  ensureUser,
  getUserById,
  listVipChats,
  getDeletionStats,
  getAdminStats,
  toggleUserSetting,
  deleteAllUserData,
} from '../lib/db_helpers.js';
import {
  isAdmin,
  buildAdminKeyboard,
  buildAdminStatsText,
} from '../lib/admin.js';
import { detectLang, normalizeLang, t } from '../lib/i18n.js';
import { BOT_CONFIG } from '../lib/config.js';
import {
  buildOnboardingKeyboard,
  buildMainKeyboard,
  buildProText,
  buildProKeyboard,
  buildSettingsKeyboard,
  buildStatusText,
  buildStatsText,
  buildStatsKeyboard,
} from '../lib/ui.js';

export default async function (callbackQuery) {
  if (!callbackQuery || !callbackQuery.id || !callbackQuery.from?.id) return;

  // Immediately dismiss Telegram client loading spinner
  await api.answerCallbackQuery({ callback_query_id: callbackQuery.id }).catch(() => {});

  const data = callbackQuery.data || '';
  const chatId = callbackQuery.message?.chat?.id ?? callbackQuery.from.id;
  const msgId = callbackQuery.message?.message_id;

  const detectedLang = detectLang(callbackQuery.from.language_code);
  const user =
    (await getUserById(callbackQuery.from.id)) ||
    (await ensureUser({
      userId: callbackQuery.from.id,
      userChatId: chatId,
      lang: detectedLang,
    }));

  const strings = t(user.lang);

  async function editOrSend(text, replyMarkup = undefined) {
    if (msgId) {
      try {
        return await api.editMessageText({
          chat_id: chatId,
          message_id: msgId,
          text,
          parse_mode: 'HTML',
          reply_markup: replyMarkup,
        });
      } catch (err) {
        // Ignore "message is not modified" or fallback to sendMessage
        const desc = String(err?.description || '').toLowerCase();
        if (desc.includes('not modified')) return;
      }
    }
    return api.sendMessage({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
  }

  if (data === 'nav:guide') {
    const guideText = strings.guide_text(BOT_CONFIG.username);
    const onboardingKb = buildOnboardingKeyboard(strings, user.userId);
    if (BOT_CONFIG.guideVideoFileId) {
      await api
        .sendVideo({
          chat_id: chatId,
          video: BOT_CONFIG.guideVideoFileId,
          caption: guideText,
          parse_mode: 'HTML',
          reply_markup: onboardingKb,
        })
        .catch(async () => {
          await api.sendMessage({
            chat_id: chatId,
            text: guideText,
            parse_mode: 'HTML',
            reply_markup: onboardingKb,
          });
        });
      return;
    }
    await api.sendMessage({
      chat_id: chatId,
      text: guideText,
      parse_mode: 'HTML',
      reply_markup: onboardingKb,
    });
    return;
  }

  if (data === 'nav:status') {
    const vips = await listVipChats(user.userId);
    await editOrSend(buildStatusText(user, vips.length, strings), buildMainKeyboard(strings));
    return;
  }

  if (data === 'nav:stats:7' || data === 'nav:stats:30') {
    const days = data.endsWith(':30') ? 30 : 7;
    const stats = await getDeletionStats(user.userId, days);
    await editOrSend(buildStatsText(stats, days, strings), buildStatsKeyboard(strings));
    return;
  }

  if (data === 'nav:pro') {
    await editOrSend(buildProText(user, strings), buildProKeyboard(strings));
    return;
  }

  if (data === 'nav:ref') {
    const refLink = `https://t.me/${BOT_CONFIG.username}?start=ref_${user.userId}`;
    await editOrSend(strings.ref_page(refLink, BOT_CONFIG.referralBonusDays), buildMainKeyboard(strings));
    return;
  }

  if (data.startsWith('adm:')) {
    if (!isAdmin(callbackQuery.from.id)) return;
    const rawPeriod = data.slice(4);
    const period = ['24h', '7d', '30d', 'all'].includes(rawPeriod) ? rawPeriod : 'all';
    const stats = await getAdminStats(period);
    await editOrSend(buildAdminStatsText(stats, period), buildAdminKeyboard(period));
    return;
  }

  if (data === 'buy:pro_1m' || data === 'buy:pro_6m') {
    const planId = data.slice(4);
    const plan = BOT_CONFIG.plans[planId];
    if (!plan) return;
    const title = planId === 'pro_6m' ? strings.invoice_title_6m : strings.invoice_title_1m;
    await api.sendInvoice({
      chat_id: chatId,
      title,
      description: strings.invoice_desc(plan.days),
      payload: `${plan.id}:${user.userId}`,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: title, amount: plan.stars }],
    });
    return;
  }

  if (data === 'nav:settings') {
    await editOrSend(strings.settings_title, buildSettingsKeyboard(user, strings));
    return;
  }

  const SETTING_MAP = {
    'set:deleted': 'notifyDeleted',
    'set:edited': 'notifyEdited',
    'set:bulk': 'notifyBulkDelete',
    'set:profile': 'notifyProfileChange',
    'set:self_deleted': 'notifySelfDeleted',
  };
  if (SETTING_MAP[data]) {
    const updated = await toggleUserSetting(user.userId, SETTING_MAP[data]);
    await editOrSend(strings.settings_title, buildSettingsKeyboard(updated || user, strings));
    return;
  }

  if (data === 'nav:lang') {
    await editOrSend(strings.lang_prompt, {
      inline_keyboard: [
        [
          { text: '🇷🇺 Русский', callback_data: 'lang:ru' },
          { text: '🇺🇦 Українська', callback_data: 'lang:ua' },
          { text: '🇬🇧 English', callback_data: 'lang:en' },
        ],
      ],
    });
    return;
  }

  if (data.startsWith('lang:')) {
    const newLang = normalizeLang(data.slice(5));
    await db
      .update(users)
      .set({ lang: newLang, updatedAt: Math.floor(Date.now() / 1000) })
      .where(eq(users.userId, user.userId))
      .run();
    const newStrings = t(newLang);
    await editOrSend(newStrings.lang_updated, buildMainKeyboard(newStrings));
    return;
  }

  if (data === 'del:confirm') {
    await deleteAllUserData(user.userId);
    await editOrSend(strings.delete_done);
    return;
  }

  if (data === 'del:cancel') {
    await editOrSend(strings.delete_cancelled, buildMainKeyboard(strings));
  }
}
