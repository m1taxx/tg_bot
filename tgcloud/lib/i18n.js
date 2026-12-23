// Localization dictionary for RU / UA / EN.
// Auto-detects language from Telegram user's language_code with fallback to 'ru'.

export function detectLang(languageCode) {
  if (!languageCode || typeof languageCode !== 'string') return 'ru';
  const code = languageCode.toLowerCase();
  if (code.startsWith('uk') || code.startsWith('ua')) return 'ua';
  if (code.startsWith('ru') || code.startsWith('be') || code.startsWith('kk')) return 'ru';
  return 'en';
}

export function normalizeLang(lang) {
  if (lang === 'ua' || lang === 'en' || lang === 'ru') return lang;
  return 'ru';
}

const DICT = {
  ru: {
    welcome: (name, botUsername) =>
      `<b>Добро пожаловать, ${name}!</b>\n\n` +
      `<b>🕵️ Попался! создан, чтобы помогать тебе в переписке.</b>\n\n` +
      `<i>Возможности бота:\n` +
      `• Мгновенно уведомит об удалении или правке сообщения 🔔\n` +
      `• Сохраняет файлы с таймером: фото / видео / голосовые / кружки ⏳</i>\n\n` +
      `<b>❓ Подключить бот:</b>\n` +
      `<blockquote>1. Нажми кнопку «Подключить»\n` +
      `2. Нажми кнопку «Изменить»\n` +
      `3. Выбери «Автоматизация чатов» (или Telegram Business → Чат-боты) и вставь: <code>@${botUsername}</code></blockquote>`,
    status_title: '📊 <b>Статус подключения</b>',
    status_active: '✅ Активно',
    status_disabled: '⛔ Отключено',
    status_not_connected: '⚠️ Ещё не подключено',
    status_body: (stateText, plan, vipCount, minDiff) =>
      `${stateText}\n` +
      `• Тариф: <code>${plan}</code>\n` +
      `• VIP-чаты: <b>${vipCount}</b>\n` +
      `• Анти-опечатки: игнор правок ≤ <b>${minDiff - 1}</b> симв.\n\n` +
      `Команды:\n` +
      `/pro — подписка Pro и рефералы\n` +
      `/settings — тумблеры уведомлений\n` +
      `/stats — статистика удалений\n` +
      `/vip — управление VIP-радаром\n` +
      `/delete_my_data — удалить все мои данные`,
    connected_ok:
      '✅ <b>Бот успешно подключён!</b>\n\n' +
      'Теперь я отслеживаю удалённые и изменённые сообщения в личных чатах и буду присылать их сюда.\n\n' +
      '💡 Чтобы сохранить <b>исчезающее фото или видео</b>: не открывай его, свайпни влево («Ответить») и отправь точку <code>.</code>',
    disconnected_ok:
      '⛔ <b>Подключение отключено.</b>\n\n' +
      'Я перестал отслеживать новые события и не буду присылать уведомления. Можно включить обратно в разделе «Автоматизация чатов» (или Telegram Business).',
    trial_activated: (days, untilDate) =>
      `🎁 <b>Активирован бесплатный Pro на ${days} дн.</b> (до <b>${untilDate}</b>) — хранение истории до 365 дней.`,
    btn_open_app: '📂 Открыть архив',
    btn_connect: '🔌 Подключить',
    btn_video_guide: '🎬 Видео-инструкция',
    btn_status: '📊 Статус',
    btn_stats: '📈 Статистика',
    btn_pro: '💎 Pro',
    btn_settings: '⚙️ Настройки',
    btn_lang: '🌐 Язык',
    btn_buy_1m: (stars) => `⭐ 1 месяц — ${stars} Stars`,
    btn_buy_6m: (stars) => `⭐ 6 месяцев — ${stars} Stars`,
    btn_unlock_pro: (stars) => `🔓 Открыть Pro (${stars} ⭐)`,
    btn_invite_friend: (days) => `🎁 +${days} дн. за друга`,
    btn_renew_pro: '⭐ Продлить Pro',
    pro_page: (isPro, untilDate, refLink, bonusDays) =>
      `💎 <b>Попался Pro</b>\n\n` +
      (isPro
        ? `Статус: <b>активен</b>${untilDate ? ` до <b>${untilDate}</b>` : ''}\n\n`
        : `Статус: <code>нет подписки</code> — уведомления приходят без текста и медиа\n\n`) +
      `Что открывает Pro:\n` +
      `• Текст и медиа <b>удалённых сообщений</b> (фото, видео, голосовые, кружки)\n` +
      `• История <b>правок</b> («было / стало»)\n` +
      `• Сохранение <b>исчезающих фото и видео</b>\n` +
      `• Монитор профиля (смена имени и @username)\n` +
      `• Хранение архива до <b>365 дней</b>\n\n` +
      `🎁 <b>Бесплатные дни за друзей:</b>\n` +
      `Пригласи друга по ссылке ниже — когда он подключит бота, ты получишь <b>+${bonusDays} дн. Pro</b>.\n` +
      `<code>${refLink}</code>`,
    ref_page: (refLink, bonusDays) =>
      `🎁 <b>Пригласи друга и получи +${bonusDays} дн. Pro</b>\n\n` +
      `Бонус начисляется автоматически, как только приглашённый друг подключит бота к аккаунту.\n\n` +
      `Твоя ссылка:\n<code>${refLink}</code>`,
    ref_bonus_awarded: (days, untilDate) =>
      `🎉 <b>Твой друг подключил бота!</b>\n` +
      `Начислено <b>+${days} дн. Pro</b>. Подписка активна до <b>${untilDate}</b>.`,
    invoice_title_1m: 'Попался Pro — 1 месяц',
    invoice_title_6m: 'Попался Pro — 6 месяцев',
    invoice_desc: (days) => `Полный доступ на ${days} дней: текст и медиа удалений, правки, исчезающие медиа.`,
    payment_success: (days, untilDate) =>
      `✅ <b>Оплата прошла!</b>\n` +
      `Добавлено <b>+${days} дн. Pro</b>. Подписка активна до <b>${untilDate}</b>.`,
    expiry_reminder_text: (dateStr) =>
      `⏳ <b>Подписка Pro скоро закончится</b>\n\n` +
      `Примерно через день (<b>${dateStr}</b>) закончится твой период Pro. После этого бот продолжит сохранять сообщения в архив, но текст, медиа и правки будут скрыты.\n\n` +
      `Продли подписку или пригласи друга, чтобы не потерять доступ.`,
    locked_deleted_alert: (sender, lifetimeStr, chatId, isVip, hasMedia) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Удалено сообщение</b> — ${sender}\n` +
      `⏱ Передумал(а) за <b>${lifetimeStr}</b>\n` +
      `ID чата: <code>${chatId}</code>\n\n` +
      (hasMedia
        ? `📎 Содержимое и медиа скрыты. Сообщение уже сохранено в архиве — активируй Pro, чтобы открыть.`
        : `Содержимое скрыто. Сообщение уже сохранено в архиве — активируй Pro, чтобы прочитать.`),
    locked_edited_alert: (sender, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Изменено сообщение</b> — ${sender}\n` +
      `ID чата: <code>${chatId}</code>\n\n` +
      `Текст «было / стало» скрыт. Правка уже сохранена в архиве — активируй Pro, чтобы посмотреть.`,
    locked_reply_media_alert: (sender, chatId, mediaType) =>
      `🔒 <b>Исчезающее медиа (${mediaType})</b> — ${sender}\n` +
      `ID чата: <code>${chatId}</code>\n\n` +
      `Пересылка медиа доступна на тарифе Pro. Активируй Pro или пригласи друга.`,
    locked_profile_alert: (chatId) =>
      `🔒 <b>Собеседник изменил профиль</b>\n` +
      `ID чата: <code>${chatId}</code>\n\n` +
      `Новое имя или @username скрыты. Активируй Pro, чтобы видеть изменения.`,
    settings_title:
      '⚙️ <b>Настройки уведомлений</b>\n\n' +
      'Нажми на пункт, чтобы включить или выключить:',
    set_deleted: 'Удалённые сообщения',
    set_edited: 'Изменённые сообщения',
    set_bulk: 'Массовое удаление (5+)',
    set_profile: 'Монитор профиля',
    bulk_deleted_alert: (count, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🚨 <b>Массовое удаление</b>\n` +
      `Удалено <b>${count}</b> сообщений подряд (ID чата: <code>${chatId}</code>).`,
    profile_changed_alert: (oldName, newName, oldUser, newUser, chatId) => {
      const rows = ['👤 <b>Собеседник изменил профиль</b>', `ID чата: <code>${chatId}</code>`];
      if (oldName !== newName) rows.push(`Имя: <s>${oldName || '—'}</s> → <b>${newName || '—'}</b>`);
      if (oldUser !== newUser) rows.push(`Юзернейм: <s>${oldUser ? '@' + oldUser : '—'}</s> → <b>${newUser ? '@' + newUser : '—'}</b>`);
      return rows.join('\n');
    },
    nudge_text: (botUsername) =>
      `<b>Ты ещё не подключил меня.</b>\n\n` +
      `1. Нажми на юзернейм (скопируется): <code>@${botUsername}</code>\n` +
      `2. Нажми <b>«Подключить»</b> или открой: <b>Настройки → Мой профиль → Автоматизация чатов</b> → вставь его.\n\n` +
      `Без подключения я не вижу твоих чатов и не ловлю удалённые сообщения.`,
    guide_text: (botUsername) =>
      `🎬 <b>Инструкция по подключению (30 сек.)</b>\n\n` +
      `1. Нажми на <code>@${botUsername}</code> — юзернейм скопируется\n` +
      `2. Нажми <b>«Подключить»</b> ниже → <b>Мой профиль → Автоматизация чатов</b> (в старых версиях: <b>Telegram Business → Чат-боты</b>)\n` +
      `3. Вставь <code>@${botUsername}</code> и нажми <b>Добавить</b>\n` +
      `4. Выбери чаты и включи доступ к сообщениям\n\n` +
      `💡 <b>Исчезающие фото/видео:</b> не открывай файл — свайпни влево и ответь <code>.</code>`,
    btn_delete_confirm: '🗑 Да, удалить всё',
    btn_cancel: 'Отмена',
    delete_ask:
      '⚠️ <b>Удалить все твои данные?</b>\n\n' +
      'Это безвозвратно удалит сохранённую историю сообщений, VIP-чаты и настройки из базы бота.',
    delete_done:
      '🗑 <b>Готово.</b> Все твои данные полностью удалены из базы.\n\n' +
      'Чтобы полностью отключить пересылку событий, также убери бота в разделе <b>Автоматизация чатов</b> (или <b>Telegram Business → Чат-боты</b>).',
    delete_cancelled: 'Удаление отменено.',
    lang_prompt: '🌐 Выбери язык интерфейса:',
    lang_updated: '✅ Язык обновлён: <b>Русский</b>',
    edited_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}✏️ <b>Изменено сообщение</b> — ${sender}`,
    deleted_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🗑 <b>Удалено сообщение</b> — ${sender}`,
    lifetime_label: (dur) => `⏱ Передумал(а) за <b>${dur}</b>`,
    reply_context_label: '↩️ В ответ на:',
    no_text: '(без текста)',
    media_label: (type) => `📎 Медиа: <code>${type}</code>`,
    media_forward_failed: '⚠️ Не удалось переслать вложение (файл мог устареть или быть ограничен).',
    reply_saved_header: (sender) => `📸 <b>Сохранено по ответу</b> — ${sender}`,
    stats_empty:
      '📈 <b>Статистика удалений</b>\n\n' +
      'Пока недостаточно данных. Как только собеседники начнут удалять сообщения, здесь появится топ «Удаляторов», среднее время сомнений и пик удалений по часам.',
    stats_header: (periodLabel, total) =>
      `📈 <b>Анти-рейтинг «Удаляторов» (${periodLabel})</b>\n` +
      `Всего удалений: <b>${total}</b>\n`,
    stats_top_title: '\n🏆 <b>Топ-3 по удалениям:</b>',
    stats_avg_life: (dur) => `\n⏱ Среднее время «сомнений»: <b>${dur}</b>`,
    stats_peak_hour: (hourStr) => `🕐 Пик удалений (UTC): <b>${hourStr}</b>`,
    stats_week: '7 дней',
    stats_month: '30 дней',
    vip_help:
      '🚨 <b>VIP-радар</b>\n\n' +
      'Важные чаты получают мгновенную метку <b>[VIP]</b> при удалении или правке.\n\n' +
      '• <code>/vip</code> — список VIP-чатов\n' +
      '• <code>/vip add &lt;chat_id&gt; [метка]</code> — добавить чат\n' +
      '• <code>/vip del &lt;chat_id&gt;</code> — убрать чат\n\n' +
      '💡 <i>chat_id можно скопировать из любого уведомления бота об удалении или правке.</i>',
    vip_list_empty: 'Список VIP-чатов пуст.',
    vip_list_title: '🚨 <b>Твои VIP-чаты:</b>',
    vip_added: (chatId) => `✅ Чат <code>${chatId}</code> добавлен в VIP-радар.`,
    vip_removed: (chatId) => `🗑 Чат <code>${chatId}</code> удалён из VIP-радара.`,
    vip_bad_id: '⚠️ Укажи корректный числовой <code>chat_id</code>.',
    chat_id_label: (id) => `ID чата: <code>${id}</code>`,
    diff_fallback_old: 'Было:',
    diff_fallback_new: 'Стало:',
    unit_sec: 'сек.',
    unit_min: 'мин.',
    unit_h: 'ч.',
    unit_d: 'д.',
    unknown_user: 'Пользователь',
    period_btn_week: '7 дней',
    period_btn_month: '30 дней',
  },
  ua: {
    welcome: (name, botUsername) =>
      `<b>Ласкаво просимо, ${name}!</b>\n\n` +
      `<b>🕵️ Попався! створений, щоб допомагати тобі в переписці.</b>\n\n` +
      `<i>Можливості бота:\n` +
      `• Миттєво сповістить про видалення або зміну повідомлення 🔔\n` +
      `• Зберігає файли з таймером: фото / відео / голосові / кружечки ⏳</i>\n\n` +
      `<b>❓ Підключити бот:</b>\n` +
      `<blockquote>1. Натисни кнопку «Підключити»\n` +
      `2. Натисни кнопку «Змінити»\n` +
      `3. Вибери «Автоматизація чатів» (або Telegram Business → Чат-боти) та встав: <code>@${botUsername}</code></blockquote>`,
    status_title: '📊 <b>Статус підключення</b>',
    status_active: '✅ Активно',
    status_disabled: '⛔ Вимкнено',
    status_not_connected: '⚠️ Ще не підключено',
    status_body: (stateText, plan, vipCount, minDiff) =>
      `${stateText}\n` +
      `• Тариф: <code>${plan}</code>\n` +
      `• VIP-чати: <b>${vipCount}</b>\n` +
      `• Анти-опечатки: ігнор правок ≤ <b>${minDiff - 1}</b> симв.\n\n` +
      `Команди:\n` +
      `/pro — підписка Pro та реферали\n` +
      `/settings — тумблери сповіщень\n` +
      `/stats — статистика видалень\n` +
      `/vip — керування VIP-радаром\n` +
      `/delete_my_data — видалити всі мої дані`,
    connected_ok:
      '✅ <b>Бот успішно підключений!</b>\n\n' +
      'Тепер я відстежую видалені та змінені повідомлення в особистих чатах і надсилатиму їх сюди.\n\n' +
      '💡 Щоб зберегти <b>фото чи відео, що зникає</b>: не відкривай його, свайпни вліво («Відповісти») і надішли крапку <code>.</code>',
    disconnected_ok:
      '⛔ <b>Підключення вимкнено.</b>\n\n' +
      'Я припинив відстежувати нові події і не надсилатиму сповіщення. Можна увімкнути знову в розділі «Автоматизація чатів» (або Telegram Business).',
    trial_activated: (days, untilDate) =>
      `🎁 <b>Активовано безкоштовний Pro на ${days} дн.</b> (до <b>${untilDate}</b>) — зберігання історії до 365 днів.`,
    btn_open_app: '📂 Відкрити архів',
    btn_connect: '🔌 Підключити',
    btn_video_guide: '🎬 Відео-інструкція',
    btn_status: '📊 Статус',
    btn_stats: '📈 Статистика',
    btn_pro: '💎 Pro',
    btn_settings: '⚙️ Налаштування',
    btn_lang: '🌐 Мова',
    btn_buy_1m: (stars) => `⭐ 1 місяць — ${stars} Stars`,
    btn_buy_6m: (stars) => `⭐ 6 місяців — ${stars} Stars`,
    btn_unlock_pro: (stars) => `🔓 Відкрити Pro (${stars} ⭐)`,
    btn_invite_friend: (days) => `🎁 +${days} дн. за друга`,
    btn_renew_pro: '⭐ Продовжити Pro',
    pro_page: (isPro, untilDate, refLink, bonusDays) =>
      `💎 <b>Попався Pro</b>\n\n` +
      (isPro
        ? `Статус: <b>активний</b>${untilDate ? ` до <b>${untilDate}</b>` : ''}\n\n`
        : `Статус: <code>немає підписки</code> — сповіщення приходять без тексту та медіа\n\n`) +
      `Що відкриває Pro:\n` +
      `• Текст і медіа <b>видалених повідомлень</b> (фото, відео, голосові, кружечки)\n` +
      `• Історія <b>змін</b> («було / стало»)\n` +
      `• Збереження <b>фото та відео, що зникають</b>\n` +
      `• Монітор профілю (зміна імені та @username)\n` +
      `• Зберігання архіву до <b>365 днів</b>\n\n` +
      `🎁 <b>Безкоштовні дні за друзів:</b>\n` +
      `Запроси друга за посиланням нижче — коли він підключить бота, ти отримаєш <b>+${bonusDays} дн. Pro</b>.\n` +
      `<code>${refLink}</code>`,
    ref_page: (refLink, bonusDays) =>
      `🎁 <b>Запроси друга та отримай +${bonusDays} дн. Pro</b>\n\n` +
      `Бонус нараховується автоматично, щойно запрошений друг підключить бота до акаунта.\n\n` +
      `Твоє посилання:\n<code>${refLink}</code>`,
    ref_bonus_awarded: (days, untilDate) =>
      `🎉 <b>Твій друг підключив бота!</b>\n` +
      `Нараховано <b>+${days} дн. Pro</b>. Підписка активна до <b>${untilDate}</b>.`,
    invoice_title_1m: 'Попався Pro — 1 місяць',
    invoice_title_6m: 'Попався Pro — 6 місяців',
    invoice_desc: (days) => `Повний доступ на ${days} днів: текст і медіа видалень, правки, медіа, що зникають.`,
    payment_success: (days, untilDate) =>
      `✅ <b>Оплата пройшла!</b>\n` +
      `Додано <b>+${days} дн. Pro</b>. Підписка активна до <b>${untilDate}</b>.`,
    expiry_reminder_text: (dateStr) =>
      `⏳ <b>Підписка Pro скоро закінчиться</b>\n\n` +
      `Приблизно через день (<b>${dateStr}</b>) закінчиться твій період Pro. Після цього бот продовжить зберігати повідомлення в архів, але текст, медіа та правки будуть приховані.\n\n` +
      `Продовж підписку або запроси друга, щоб не втратити доступ.`,
    locked_deleted_alert: (sender, lifetimeStr, chatId, isVip, hasMedia) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Видалено повідомлення</b> — ${sender}\n` +
      `⏱ Передумав(ла) за <b>${lifetimeStr}</b>\n` +
      `ID чату: <code>${chatId}</code>\n\n` +
      (hasMedia
        ? `📎 Вміст і медіа приховані. Повідомлення вже збережено в архіві — активуй Pro, щоб відкрити.`
        : `Вміст приховано. Повідомлення вже збережено в архіві — активуй Pro, щоб прочитати.`),
    locked_edited_alert: (sender, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Змінено повідомлення</b> — ${sender}\n` +
      `ID чату: <code>${chatId}</code>\n\n` +
      `Текст «було / стало» приховано. Правка вже збережена в архіві — активуй Pro, щоб подивитись.`,
    locked_reply_media_alert: (sender, chatId, mediaType) =>
      `🔒 <b>Медіа, що зникає (${mediaType})</b> — ${sender}\n` +
      `ID чату: <code>${chatId}</code>\n\n` +
      `Пересилання медіа доступне на тарифі Pro. Активуй Pro або запроси друга.`,
    locked_profile_alert: (chatId) =>
      `🔒 <b>Співрозмовник змінив профіль</b>\n` +
      `ID чату: <code>${chatId}</code>\n\n` +
      `Нове імʼя або @username приховані. Активуй Pro, щоб бачити зміни.`,
    settings_title:
      '⚙️ <b>Налаштування сповіщень</b>\n\n' +
      'Натисни на пункт, щоб увімкнути або вимкнути:',
    set_deleted: 'Видалені повідомлення',
    set_edited: 'Змінені повідомлення',
    set_bulk: 'Масове видалення (5+)',
    set_profile: 'Монітор профілю',
    bulk_deleted_alert: (count, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🚨 <b>Масове видалення</b>\n` +
      `Видалено <b>${count}</b> повідомлень поспіль (ID чату: <code>${chatId}</code>).`,
    profile_changed_alert: (oldName, newName, oldUser, newUser, chatId) => {
      const rows = ['👤 <b>Співрозмовник змінив профіль</b>', `ID чату: <code>${chatId}</code>`];
      if (oldName !== newName) rows.push(`Імʼя: <s>${oldName || '—'}</s> → <b>${newName || '—'}</b>`);
      if (oldUser !== newUser) rows.push(`Юзернейм: <s>${oldUser ? '@' + oldUser : '—'}</s> → <b>${newUser ? '@' + newUser : '—'}</b>`);
      return rows.join('\n');
    },
    nudge_text: (botUsername) =>
      `<b>Ти ще не підключив мене.</b>\n\n` +
      `1. Натисни на юзернейм (скопіюється): <code>@${botUsername}</code>\n` +
      `2. Натисни <b>«Підключити»</b> або відкрий: <b>Налаштування → Мій профіль → Автоматизація чатів</b> → встав його.\n\n` +
      `Без підключення я не бачу твоїх чатів і не ловлю видалені повідомлення.`,
    guide_text: (botUsername) =>
      `🎬 <b>Інструкція з підключення (30 сек.)</b>\n\n` +
      `1. Натисни на <code>@${botUsername}</code> — юзернейм скопіюється\n` +
      `2. Натисни <b>«Підключити»</b> нижче → <b>Мій профіль → Автоматизація чатів</b> (у старіших версіях: <b>Telegram Business → Чат-боти</b>)\n` +
      `3. Встав <code>@${botUsername}</code> і натисни <b>Додати</b>\n` +
      `4. Обери чати та увімкни доступ до повідомлень\n\n` +
      `💡 <b>Фото/відео, що зникають:</b> не відкривай файл — свайпни вліво й відповідай <code>.</code>`,
    btn_delete_confirm: '🗑 Так, видалити все',
    btn_cancel: 'Скасувати',
    delete_ask:
      '⚠️ <b>Видалити всі твої дані?</b>\n\n' +
      'Це безповоротно видалить збережену історію повідомлень, VIP-чати та налаштування з бази бота.',
    delete_done:
      '🗑 <b>Готово.</b> Усі твої дані повністю видалено з бази.\n\n' +
      'Щоб повністю вимкнути пересилання подій, також прибери бота в розділі <b>Автоматизація чатів</b> (або <b>Telegram Business → Чат-боти</b>).',
    delete_cancelled: 'Видалення скасовано.',
    lang_prompt: '🌐 Обери мову інтерфейсу:',
    lang_updated: '✅ Мову оновлено: <b>Українська</b>',
    edited_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}✏️ <b>Змінено повідомлення</b> — ${sender}`,
    deleted_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🗑 <b>Видалено повідомлення</b> — ${sender}`,
    lifetime_label: (dur) => `⏱ Передумав(ла) за <b>${dur}</b>`,
    reply_context_label: '↩️ У відповідь на:',
    no_text: '(без тексту)',
    media_label: (type) => `📎 Медіа: <code>${type}</code>`,
    media_forward_failed: '⚠️ Не вдалося переслати вкладення (файл міг застаріти або бути обмежений).',
    reply_saved_header: (sender) => `📸 <b>Збережено за відповіддю</b> — ${sender}`,
    stats_empty:
      '📈 <b>Статистика видалень</b>\n\n' +
      'Поки недостатньо даних. Щойно співрозмовники почнуть видаляти повідомлення, тут зʼявиться топ «Видалячів», середній час сумнівів і пік видалень по годинах.',
    stats_header: (periodLabel, total) =>
      `📈 <b>Анти-рейтинг «Видалячів» (${periodLabel})</b>\n` +
      `Усього видалень: <b>${total}</b>\n`,
    stats_top_title: '\n🏆 <b>Топ-3 за видаленнями:</b>',
    stats_avg_life: (dur) => `\n⏱ Середній час «сумнівів»: <b>${dur}</b>`,
    stats_peak_hour: (hourStr) => `🕐 Пік видалень (UTC): <b>${hourStr}</b>`,
    stats_week: '7 днів',
    stats_month: '30 днів',
    vip_help:
      '🚨 <b>VIP-радар</b>\n\n' +
      'Важливі чати отримують миттєву мітку <b>[VIP]</b> при видаленні або правці.\n\n' +
      '• <code>/vip</code> — список VIP-чатів\n' +
      '• <code>/vip add &lt;chat_id&gt; [мітка]</code> — додати чат\n' +
      '• <code>/vip del &lt;chat_id&gt;</code> — прибрати чат\n\n' +
      '💡 <i>chat_id можна скопіювати з будь-якого сповіщення бота про видалення чи правку.</i>',
    vip_list_empty: 'Список VIP-чатів порожній.',
    vip_list_title: '🚨 <b>Твої VIP-чати:</b>',
    vip_added: (chatId) => `✅ Чат <code>${chatId}</code> додано до VIP-радару.`,
    vip_removed: (chatId) => `🗑 Чат <code>${chatId}</code> видалено з VIP-радару.`,
    vip_bad_id: '⚠️ Вкажи коректний числовий <code>chat_id</code>.',
    chat_id_label: (id) => `ID чату: <code>${id}</code>`,
    diff_fallback_old: 'Було:',
    diff_fallback_new: 'Стало:',
    unit_sec: 'сек.',
    unit_min: 'хв.',
    unit_h: 'год.',
    unit_d: 'д.',
    unknown_user: 'Користувач',
    period_btn_week: '7 днів',
    period_btn_month: '30 днів',
  },
  en: {
    welcome: (name, botUsername) =>
      `<b>Welcome, ${name}!</b>\n\n` +
      `<b>🕵️ Popalsya! helps you stay on top of your chats.</b>\n\n` +
      `<i>What it does:\n` +
      `• Alerts you on deleted or edited messages 🔔\n` +
      `• Saves disappearing media: photos / videos / voice / video notes ⏳</i>\n\n` +
      `<b>❓ Connect the bot:</b>\n` +
      `<blockquote>1. Tap the “Connect” button\n` +
      `2. Tap “Edit”\n` +
      `3. Open “Chat Automation” (or Telegram Business → Chatbots) and paste: <code>@${botUsername}</code></blockquote>`,
    status_title: '📊 <b>Connection Status</b>',
    status_active: '✅ Active',
    status_disabled: '⛔ Disabled',
    status_not_connected: '⚠️ Not connected yet',
    status_body: (stateText, plan, vipCount, minDiff) =>
      `${stateText}\n` +
      `• Plan: <code>${plan}</code>\n` +
      `• VIP chats: <b>${vipCount}</b>\n` +
      `• Typo filter: ignore edits ≤ <b>${minDiff - 1}</b> chars\n\n` +
      `Commands:\n` +
      `/pro — Pro plan & referrals\n` +
      `/settings — notification toggles\n` +
      `/stats — deletion stats\n` +
      `/vip — manage VIP radar\n` +
      `/delete_my_data — delete all my data`,
    connected_ok:
      '✅ <b>Bot connected!</b>\n\n' +
      'I will now track deleted and edited messages in your private chats and forward alerts here.\n\n' +
      '💡 To save a <b>disappearing photo or video</b>: don\'t open it, swipe left (Reply), and send a dot <code>.</code>',
    disconnected_ok:
      '⛔ <b>Connection disabled.</b>\n\n' +
      'I stopped tracking new events and will not send notifications. You can re-enable it in Chat Automation (or Telegram Business) settings.',
    trial_activated: (days, untilDate) =>
      `🎁 <b>Free ${days}-day Pro trial activated</b> (until <b>${untilDate}</b>) — 365-day history retention.`,
    btn_open_app: '📂 Open archive',
    btn_connect: '🔌 Connect',
    btn_video_guide: '🎬 Video guide',
    btn_status: '📊 Status',
    btn_stats: '📈 Stats',
    btn_pro: '💎 Pro',
    btn_settings: '⚙️ Settings',
    btn_lang: '🌐 Language',
    btn_buy_1m: (stars) => `⭐ 1 month — ${stars} Stars`,
    btn_buy_6m: (stars) => `⭐ 6 months — ${stars} Stars`,
    btn_unlock_pro: (stars) => `🔓 Unlock Pro (${stars} ⭐)`,
    btn_invite_friend: (days) => `🎁 +${days}d per friend`,
    btn_renew_pro: '⭐ Renew Pro',
    pro_page: (isPro, untilDate, refLink, bonusDays) =>
      `💎 <b>Popalsya Pro</b>\n\n` +
      (isPro
        ? `Status: <b>active</b>${untilDate ? ` until <b>${untilDate}</b>` : ''}\n\n`
        : `Status: <code>expired</code> — alerts arrive without text or media\n\n`) +
      `What Pro unlocks:\n` +
      `• Full text & media of <b>deleted messages</b> (photo, video, voice, video notes)\n` +
      `• <b>Edit history</b> diff (before / after)\n` +
      `• Saving <b>disappearing photos & videos</b>\n` +
      `• Contact profile monitor (name / @username)\n` +
      `• Archive retention up to <b>365 days</b>\n\n` +
      `🎁 <b>Free days for referrals:</b>\n` +
      `Share your link — when a friend connects the bot, you get <b>+${bonusDays} days of Pro</b>.\n` +
      `<code>${refLink}</code>`,
    ref_page: (refLink, bonusDays) =>
      `🎁 <b>Invite a friend & get +${bonusDays} days of Pro</b>\n\n` +
      `The bonus is awarded automatically once your friend connects the bot to their account.\n\n` +
      `Your link:\n<code>${refLink}</code>`,
    ref_bonus_awarded: (days, untilDate) =>
      `🎉 <b>Your friend connected the bot!</b>\n` +
      `Added <b>+${days} days of Pro</b>. Active until <b>${untilDate}</b>.`,
    invoice_title_1m: 'Popalsya Pro — 1 month',
    invoice_title_6m: 'Popalsya Pro — 6 months',
    invoice_desc: (days) => `Full access for ${days} days: deleted text & media, edit diffs, disappearing media.`,
    payment_success: (days, untilDate) =>
      `✅ <b>Payment received!</b>\n` +
      `Added <b>+${days} days of Pro</b>. Active until <b>${untilDate}</b>.`,
    expiry_reminder_text: (dateStr) =>
      `⏳ <b>Your Pro subscription is ending soon</b>\n\n` +
      `In about a day (<b>${dateStr}</b>), your Pro period ends. The bot will keep saving messages to your archive, but text, media, and edit diffs will be hidden.\n\n` +
      `Renew now or invite a friend to keep full access.`,
    locked_deleted_alert: (sender, lifetimeStr, chatId, isVip, hasMedia) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Message deleted</b> — ${sender}\n` +
      `⏱ Changed mind in <b>${lifetimeStr}</b>\n` +
      `Chat ID: <code>${chatId}</code>\n\n` +
      (hasMedia
        ? `📎 Content & media hidden. Already saved in your archive — unlock Pro to view.`
        : `Content hidden. Already saved in your archive — unlock Pro to read.`),
    locked_edited_alert: (sender, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🔒 <b>Message edited</b> — ${sender}\n` +
      `Chat ID: <code>${chatId}</code>\n\n` +
      `Before/after text is hidden. Already saved in your archive — unlock Pro to inspect.`,
    locked_reply_media_alert: (sender, chatId, mediaType) =>
      `🔒 <b>Disappearing media (${mediaType})</b> — ${sender}\n` +
      `Chat ID: <code>${chatId}</code>\n\n` +
      `Media forwarding requires Pro. Activate Pro or invite a friend.`,
    locked_profile_alert: (chatId) =>
      `🔒 <b>Contact updated profile</b>\n` +
      `Chat ID: <code>${chatId}</code>\n\n` +
      `New name or @username is hidden. Unlock Pro to see changes.`,
    settings_title:
      '⚙️ <b>Notification settings</b>\n\n' +
      'Tap an item to toggle it on or off:',
    set_deleted: 'Deleted messages',
    set_edited: 'Edited messages',
    set_bulk: 'Bulk delete alert (5+)',
    set_profile: 'Profile monitor',
    bulk_deleted_alert: (count, chatId, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🚨 <b>Bulk deletion</b>\n` +
      `<b>${count}</b> messages deleted in a row (Chat ID: <code>${chatId}</code>).`,
    profile_changed_alert: (oldName, newName, oldUser, newUser, chatId) => {
      const rows = ['👤 <b>Contact updated profile</b>', `Chat ID: <code>${chatId}</code>`];
      if (oldName !== newName) rows.push(`Name: <s>${oldName || '—'}</s> → <b>${newName || '—'}</b>`);
      if (oldUser !== newUser) rows.push(`Username: <s>${oldUser ? '@' + oldUser : '—'}</s> → <b>${newUser ? '@' + newUser : '—'}</b>`);
      return rows.join('\n');
    },
    nudge_text: (botUsername) =>
      `<b>You haven't connected me yet.</b>\n\n` +
      `1. Tap the username to copy: <code>@${botUsername}</code>\n` +
      `2. Tap <b>Connect</b> or open: <b>Settings → My Profile → Chat Automation</b> → paste it.\n\n` +
      `Without connecting, I can't see your chats or catch deleted messages.`,
    guide_text: (botUsername) =>
      `🎬 <b>Setup guide (30 sec)</b>\n\n` +
      `1. Tap <code>@${botUsername}</code> to copy\n` +
      `2. Tap <b>Connect</b> below → <b>My Profile → Chat Automation</b> (or <b>Telegram Business → Chatbots</b>)\n` +
      `3. Paste <code>@${botUsername}</code> and tap <b>Add</b>\n` +
      `4. Pick chats and enable message permissions\n\n` +
      `💡 <b>Disappearing media:</b> don't open it — swipe left and reply <code>.</code>`,
    btn_delete_confirm: '🗑 Yes, delete all',
    btn_cancel: 'Cancel',
    delete_ask:
      '⚠️ <b>Delete all your data?</b>\n\n' +
      'This will permanently wipe your saved message history, VIP chats, and settings from the bot database.',
    delete_done:
      '🗑 <b>Done.</b> All your data has been permanently deleted.\n\n' +
      'To completely stop Telegram from forwarding updates, also remove the bot in <b>Chat Automation</b> (or <b>Telegram Business → Chatbots</b>).',
    delete_cancelled: 'Deletion cancelled.',
    lang_prompt: '🌐 Choose interface language:',
    lang_updated: '✅ Language updated: <b>English</b>',
    edited_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}✏️ <b>Message edited</b> — ${sender}`,
    deleted_header: (sender, isVip) =>
      `${isVip ? '🚨 <b>[VIP]</b> ' : ''}🗑 <b>Message deleted</b> — ${sender}`,
    lifetime_label: (dur) => `⏱ Changed mind in <b>${dur}</b>`,
    reply_context_label: '↩️ Replying to:',
    no_text: '(no text)',
    media_label: (type) => `📎 Media: <code>${type}</code>`,
    media_forward_failed: '⚠️ Could not forward attachment (file may have expired or been restricted).',
    reply_saved_header: (sender) => `📸 <b>Saved from reply</b> — ${sender}`,
    stats_empty:
      '📈 <b>Deletion Stats</b>\n\n' +
      'Not enough data yet. Once contacts start deleting messages, your top deleters, average hesitation time, and peak hour will appear here.',
    stats_header: (periodLabel, total) =>
      `📈 <b>Top Deleters (${periodLabel})</b>\n` +
      `Total deletions: <b>${total}</b>\n`,
    stats_top_title: '\n🏆 <b>Top 3 deleters:</b>',
    stats_avg_life: (dur) => `\n⏱ Avg hesitation time: <b>${dur}</b>`,
    stats_peak_hour: (hourStr) => `🕐 Peak hour (UTC): <b>${hourStr}</b>`,
    stats_week: '7 days',
    stats_month: '30 days',
    vip_help:
      '🚨 <b>VIP Radar</b>\n\n' +
      'Important chats get an instant <b>[VIP]</b> tag on deletions and edits.\n\n' +
      '• <code>/vip</code> — list VIP chats\n' +
      '• <code>/vip add &lt;chat_id&gt; [label]</code> — add a chat\n' +
      '• <code>/vip del &lt;chat_id&gt;</code> — remove a chat\n\n' +
      '💡 <i>You can copy chat_id from any deletion or edit alert sent by this bot.</i>',
    vip_list_empty: 'Your VIP chat list is empty.',
    vip_list_title: '🚨 <b>Your VIP chats:</b>',
    vip_added: (chatId) => `✅ Chat <code>${chatId}</code> added to VIP radar.`,
    vip_removed: (chatId) => `🗑 Chat <code>${chatId}</code> removed from VIP radar.`,
    vip_bad_id: '⚠️ Provide a valid numeric <code>chat_id</code>.',
    chat_id_label: (id) => `Chat ID: <code>${id}</code>`,
    diff_fallback_old: 'Before:',
    diff_fallback_new: 'After:',
    unit_sec: 's',
    unit_min: 'm',
    unit_h: 'h',
    unit_d: 'd',
    unknown_user: 'User',
    period_btn_week: '7 days',
    period_btn_month: '30 days',
  },
};

export function t(lang) {
  return DICT[normalizeLang(lang)];
}
