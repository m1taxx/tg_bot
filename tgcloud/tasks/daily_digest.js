import { api } from 'sdk';
import { BOT_CONFIG } from '../lib/config.js';
import { getAdminStats, getBotState, setBotState } from '../lib/db_helpers.js';
import { buildDailyDigestText } from '../lib/admin.js';

/**
 * Daily admin summary (UTC date guarded so it sends at most once per day).
 * Triggered by tgcloud.jsonc cron ("0 20 * * *") and by local/run.mjs.
 */
export default async function () {
  const admins = BOT_CONFIG.adminUserIds || [];
  if (admins.length === 0) return;

  const todayKey = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  const lastSent = await getBotState('last_daily_digest_date');
  if (lastSent === todayKey) {
    return;
  }

  const stats = await getAdminStats('24h');
  const text = buildDailyDigestText(stats);

  for (const adminId of admins) {
    try {
      await api.sendMessage({
        chat_id: adminId,
        text,
        parse_mode: 'HTML',
      });
    } catch (err) {
      console.warn('daily_digest send error:', adminId, err?.description || err?.message || err);
    }
  }

  await setBotState('last_daily_digest_date', todayKey);
}
