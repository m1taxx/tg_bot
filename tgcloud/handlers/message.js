import { api, tasks } from 'sdk';
import {
  ensureUser,
  getUserById,
  listVipChats,
  addVipChat,
  removeVipChat,
  getDeletionStats,
  grantProDays,
  revokePro,
  recordPayment,
  getAdminStats,
  getAdminUserSummary,
  getAdminReferrerStats,
  formatDateShort,
} from '../lib/db_helpers.js';
import {
  isAdmin,
  buildAdminKeyboard,
  buildAdminStatsText,
  buildAdminUserCard,
  buildAdminReferrerCard,
} from '../lib/admin.js';
import { detectLang, t } from '../lib/i18n.js';
import { escapeHtml } from '../lib/format.js';
import { BOT_CONFIG } from '../lib/config.js';
import {
  buildOnboardingKeyboard,
  buildMainKeyboard,
  buildProText,
  buildProKeyboard,
  buildSettingsKeyboard,
  buildStatsText,
  buildStatsKeyboard,
  buildStatusText,
} from '../lib/ui.js';

export default async function (message) {
  if (!message || !message.chat?.id || !message.from?.id) return;

  // Ignore non-private chats for bot commands/payments
  if (message.chat.type && message.chat.type !== 'private') return;

  const detectedLang = detectLang(message.from.language_code);

  // Handle completed Telegram Stars payment (idempotent via charge_id)
  if (message.successful_payment) {
    const payment = message.successful_payment;
    const [planId, targetUserIdRaw] = String(payment.invoice_payload || '').split(':');
    const plan = BOT_CONFIG.plans[planId];
    if (!plan || payment.currency !== 'XTR') return;
    if (Number(payment.total_amount) !== plan.stars) return;

    const targetUserId = Number(targetUserIdRaw) || message.from.id;
    const user =
      (await getUserById(targetUserId)) ||
      (await ensureUser({
        userId: targetUserId,
        userChatId: message.chat.id,
        lang: detectedLang,
      }));

    const recorded = await recordPayment({
      userId: user.userId,
      planId: plan.id,
      starsAmount: payment.total_amount ?? plan.stars,
      days: plan.days,
      chargeId: payment.telegram_payment_charge_id,
    });
    if (recorded.duplicate) {
      return;
    }

    const updated = await grantProDays(user.userId, plan.days);
    const activeUser = updated || user;

    // Schedule reminder roughly 1 day before the paid subscription ends
    if (activeUser.subscriptionUntil) {
      const now = Math.floor(Date.now() / 1000);
      const delay = Math.max(60, activeUser.subscriptionUntil - now - BOT_CONFIG.expiryReminderSeconds);
      await tasks
        .enqueue('expiry_reminder', { userId: activeUser.userId }, { delay })
        .catch(() => {});
    }

    const strings = t(activeUser.lang);
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.payment_success(plan.days, formatDateShort(activeUser.subscriptionUntil)),
      parse_mode: 'HTML',
      reply_markup: buildMainKeyboard(strings),
    });
    return;
  }

  // Helper for admin: send any video/GIF to the bot to get its file_id for config.js
  if (isAdmin(message.from.id) && (message.video?.file_id || message.animation?.file_id)) {
    const fileId = message.video?.file_id || message.animation?.file_id;
    const kind = message.video ? 'video' : 'animation';
    await api.sendMessage({
      chat_id: message.chat.id,
      text:
        `🎬 <b>${kind} file_id:</b>\n<code>${escapeHtml(fileId)}</code>\n\n` +
        `Вставь его в <code>tgcloud/lib/config.js</code> → <code>welcomeVideoFileId</code> (для /start) или <code>guideVideoFileId</code> (для кнопки «Видео-инструкция»).`,
      parse_mode: 'HTML',
    });
    return;
  }

  const text = (message.text || '').trim();
  if (!text.startsWith('/')) return;

  const [rawCmd, ...args] = text.split(/\s+/);
  const cmd = rawCmd.split('@')[0].toLowerCase();

  // Parse optional referral deep-link: /start ref_<user_id>
  let referredBy = null;
  if (cmd === '/start' && args[0] && args[0].startsWith('ref_')) {
    const parsed = Number(args[0].slice(4));
    if (Number.isInteger(parsed) && parsed > 0) {
      referredBy = parsed;
    }
  }

  const user =
    (await getUserById(message.from.id)) ||
    (await ensureUser({
      userId: message.from.id,
      userChatId: message.chat.id,
      lang: detectedLang,
      referredBy,
    }));

  const strings = t(user.lang);

  if (cmd === '/start') {
    const name = escapeHtml(message.from.first_name || strings.unknown_user);
    const isConnected = Boolean(user.isEnabled && user.businessConnectionId);
    const welcomeText = strings.welcome(name, BOT_CONFIG.username);
    const replyMarkup = isConnected
      ? buildMainKeyboard(strings)
      : buildOnboardingKeyboard(strings, user.userId);

    if (BOT_CONFIG.welcomeVideoFileId) {
      await api
        .sendVideo({
          chat_id: message.chat.id,
          video: BOT_CONFIG.welcomeVideoFileId,
          caption: welcomeText,
          parse_mode: 'HTML',
          reply_markup: replyMarkup,
        })
        .catch(async (err) => {
          console.warn('sendVideo on /start failed:', err?.description || err?.message || err);
          await api.sendMessage({
            chat_id: message.chat.id,
            text: welcomeText,
            parse_mode: 'HTML',
            reply_markup: replyMarkup,
          });
        });
    } else {
      await api.sendMessage({
        chat_id: message.chat.id,
        text: welcomeText,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      });
    }

    // Schedule a 1-minute onboarding reminder if the user hasn't connected yet.
    if (!isConnected && !user.nudgeSent) {
      await tasks
        .enqueue(
          'onboarding_nudge',
          { userId: user.userId },
          { delay: BOT_CONFIG.nudgeDelaySeconds }
        )
        .catch((err) => {
          console.warn('enqueue onboarding_nudge failed:', err?.description || err?.message || err);
        });
    }
    return;
  }

  if (cmd === '/pro' || cmd === '/premium' || cmd === '/buy') {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: buildProText(user, strings),
      parse_mode: 'HTML',
      reply_markup: buildProKeyboard(strings),
    });
    return;
  }

  if (cmd === '/ref') {
    const refLink = `https://t.me/${BOT_CONFIG.username}?start=ref_${user.userId}`;
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.ref_page(refLink, BOT_CONFIG.referralBonusDays),
      parse_mode: 'HTML',
      reply_markup: buildMainKeyboard(strings),
    });
    return;
  }

  if (cmd === '/status') {
    const vips = await listVipChats(user.userId);
    await api.sendMessage({
      chat_id: message.chat.id,
      text: buildStatusText(user, vips.length, strings),
      parse_mode: 'HTML',
      reply_markup: buildMainKeyboard(strings),
    });
    return;
  }

  if (cmd === '/stats') {
    const days = args[0] === '30' || args[0] === 'month' ? 30 : 7;
    const stats = await getDeletionStats(user.userId, days);
    await api.sendMessage({
      chat_id: message.chat.id,
      text: buildStatsText(stats, days, strings),
      parse_mode: 'HTML',
      reply_markup: buildStatsKeyboard(strings),
    });
    return;
  }

  if (cmd === '/vip') {
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'add') {
      const chatId = Number(args[1]);
      if (!Number.isInteger(chatId) || chatId === 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: strings.vip_bad_id,
          parse_mode: 'HTML',
        });
        return;
      }
      const label = args.slice(2).join(' ').trim() || null;
      await addVipChat(user.userId, chatId, label);
      await api.sendMessage({
        chat_id: message.chat.id,
        text: strings.vip_added(chatId),
        parse_mode: 'HTML',
      });
      return;
    }

    if (sub === 'del' || sub === 'remove') {
      const chatId = Number(args[1]);
      if (!Number.isInteger(chatId) || chatId === 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: strings.vip_bad_id,
          parse_mode: 'HTML',
        });
        return;
      }
      await removeVipChat(user.userId, chatId);
      await api.sendMessage({
        chat_id: message.chat.id,
        text: strings.vip_removed(chatId),
        parse_mode: 'HTML',
      });
      return;
    }

    const vips = await listVipChats(user.userId);
    if (vips.length === 0) {
      await api.sendMessage({
        chat_id: message.chat.id,
        text: `${strings.vip_list_empty}\n\n${strings.vip_help}`,
        parse_mode: 'HTML',
      });
      return;
    }
    const listText = vips
      .map((v) => `• <code>${v.chatId}</code>${v.label ? ` — ${escapeHtml(v.label)}` : ''}`)
      .join('\n');
    await api.sendMessage({
      chat_id: message.chat.id,
      text: `${strings.vip_list_title}\n${listText}\n\n${strings.vip_help}`,
      parse_mode: 'HTML',
    });
    return;
  }

  if (cmd === '/settings') {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.settings_title,
      parse_mode: 'HTML',
      reply_markup: buildSettingsKeyboard(user, strings),
    });
    return;
  }

  if (cmd === '/lang') {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.lang_prompt,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '🇷🇺 Русский', callback_data: 'lang:ru' },
            { text: '🇺🇦 Українська', callback_data: 'lang:ua' },
            { text: '🇬🇧 English', callback_data: 'lang:en' },
          ],
        ],
      },
    });
    return;
  }

  if (cmd === '/paysupport') {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.paysupport_text.replace('{userId}', String(user.userId)),
      parse_mode: 'HTML',
      reply_markup: buildMainKeyboard(strings),
    });
    return;
  }

  if (cmd === '/delete_my_data') {
    await api.sendMessage({
      chat_id: message.chat.id,
      text: strings.delete_ask,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: strings.btn_delete_confirm, callback_data: 'del:confirm' },
            { text: strings.btn_cancel, callback_data: 'del:cancel' },
          ],
        ],
      },
    });
    return;
  }

  if (cmd === '/admin') {
    if (!isAdmin(message.from.id)) return;
    const sub = (args[0] || '').toLowerCase();

    if (sub === 'user') {
      const targetId = Number(args[1]);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: 'Использование: <code>/admin user &lt;id&gt;</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      const target = await getUserById(targetId);
      const summary = target ? await getAdminUserSummary(targetId) : null;
      await api.sendMessage({
        chat_id: message.chat.id,
        text: buildAdminUserCard(target, summary),
        parse_mode: 'HTML',
      });
      return;
    }

    if (sub === 'ref') {
      const referrerId = Number(args[1]);
      if (!Number.isInteger(referrerId) || referrerId <= 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: 'Использование: <code>/admin ref &lt;id&gt;</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      const [referrerUser, refStats] = await Promise.all([
        getUserById(referrerId),
        getAdminReferrerStats(referrerId),
      ]);
      await api.sendMessage({
        chat_id: message.chat.id,
        text: buildAdminReferrerCard(referrerId, referrerUser, refStats),
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
      return;
    }

    if (sub === 'grant') {
      const targetId = Number(args[1]);
      const days = Number(args[2]);
      if (!Number.isInteger(targetId) || targetId <= 0 || !Number.isFinite(days) || days <= 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: 'Использование: <code>/admin grant &lt;id&gt; &lt;days&gt;</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      const updated = await grantProDays(targetId, Math.floor(days));
      if (!updated) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: '⚠️ Пользователь не найден.',
          parse_mode: 'HTML',
        });
        return;
      }
      await api.sendMessage({
        chat_id: message.chat.id,
        text: `✅ Пользователю <code>${targetId}</code> выдано <b>+${Math.floor(days)} дн. Pro</b> (до <b>${formatDateShort(updated.subscriptionUntil)}</b>).`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (sub === 'revoke') {
      const targetId = Number(args[1]);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: 'Использование: <code>/admin revoke &lt;id&gt;</code>',
          parse_mode: 'HTML',
        });
        return;
      }
      const updated = await revokePro(targetId);
      if (!updated) {
        await api.sendMessage({
          chat_id: message.chat.id,
          text: '⚠️ Пользователь не найден.',
          parse_mode: 'HTML',
        });
        return;
      }
      await api.sendMessage({
        chat_id: message.chat.id,
        text: `⛔ У пользователя <code>${targetId}</code> снят доступ Pro.`,
        parse_mode: 'HTML',
      });
      return;
    }

    const stats = await getAdminStats('all');
    await api.sendMessage({
      chat_id: message.chat.id,
      text: buildAdminStatsText(stats, 'all'),
      parse_mode: 'HTML',
      reply_markup: buildAdminKeyboard('all'),
    });
  }
}
