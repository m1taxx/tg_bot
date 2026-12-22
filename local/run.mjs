// Local long-polling runner that executes the exact same tgcloud/ handlers & tasks.
// Run:
//   $env:BOT_TOKEN="YOUR_NEW_TOKEN"; node --import ./local/register.mjs local/run.mjs

import { api } from 'sdk';
import onMessage from '../tgcloud/handlers/message.js';
import onCallbackQuery from '../tgcloud/handlers/callback_query.js';
import onBusinessConnection from '../tgcloud/handlers/business_connection.js';
import onBusinessMessage from '../tgcloud/handlers/business_message.js';
import onEditedBusinessMessage from '../tgcloud/handlers/edited_business_message.js';
import onDeletedBusinessMessages from '../tgcloud/handlers/deleted_business_messages.js';
import onPreCheckoutQuery from '../tgcloud/handlers/pre_checkout_query.js';
import runCleanup from '../tgcloud/tasks/cleanup.js';
import runExpiryReminder from '../tgcloud/tasks/expiry_reminder.js';
import runDailyDigest from '../tgcloud/tasks/daily_digest.js';
import { findUsersDueForExpiryReminder } from '../tgcloud/lib/db_helpers.js';

const TOKEN = process.env.BOT_TOKEN;
if (!TOKEN) {
  console.error(
    'Missing BOT_TOKEN env var.\n' +
    'PowerShell example:\n' +
    '  $env:BOT_TOKEN="YOUR_NEW_TOKEN"; npm run dev:local'
  );
  process.exit(1);
}

const ALLOWED_UPDATES = [
  'message',
  'callback_query',
  'pre_checkout_query',
  'business_connection',
  'business_message',
  'edited_business_message',
  'deleted_business_messages',
];

async function dispatch(update) {
  const ctx = { update };
  if (update.message) return onMessage(update.message, ctx);
  if (update.callback_query) return onCallbackQuery(update.callback_query, ctx);
  if (update.pre_checkout_query) return onPreCheckoutQuery(update.pre_checkout_query, ctx);
  if (update.business_connection) return onBusinessConnection(update.business_connection, ctx);
  if (update.business_message) return onBusinessMessage(update.business_message, ctx);
  if (update.edited_business_message) return onEditedBusinessMessage(update.edited_business_message, ctx);
  if (update.deleted_business_messages) return onDeletedBusinessMessages(update.deleted_business_messages, ctx);
}

async function sweepExpiryReminders() {
  try {
    const due = await findUsersDueForExpiryReminder();
    for (const u of due) {
      await runExpiryReminder({ userId: u.userId });
    }
  } catch (err) {
    console.error('expiry reminder sweep error:', err?.message || err);
  }
}

async function maybeSendDailyDigest() {
  try {
    const hourUtc = new Date().getUTCHours();
    if (hourUtc >= 20) {
      await runDailyDigest();
    }
  } catch (err) {
    console.error('daily digest error:', err?.message || err);
  }
}

async function main() {
  const me = await api.getMe();
  console.log(`Started @${me.username} (can_connect_to_business=${Boolean(me.can_connect_to_business)})`);
  if (!me.can_connect_to_business) {
    console.warn('WARNING: Secretary Mode is OFF in @BotFather! Enable Bot Settings -> Secretary Mode.');
  }

  // Schedule daily cleanup locally (every 24h)
  setInterval(() => {
    runCleanup().catch((e) => console.error('cleanup error:', e?.message || e));
  }, 86400 * 1000);

  // Check for expiring trials/subscriptions (~24h left) on boot and every 10 minutes
  sweepExpiryReminders();
  setInterval(sweepExpiryReminders, 10 * 60 * 1000);

  // Check once an hour whether it's time (20:00+ UTC) to send the daily admin summary
  maybeSendDailyDigest();
  setInterval(maybeSendDailyDigest, 60 * 60 * 1000);

  let offset = 0;
  while (true) {
    try {
      const updates = await api.getUpdates({
        offset,
        timeout: 25,
        allowed_updates: ALLOWED_UPDATES,
      });
      for (const u of updates) {
        offset = u.update_id + 1;
        dispatch(u).catch((err) => {
          console.error(`Update ${u.update_id} failed:`, err?.message || err);
        });
      }
    } catch (err) {
      console.error('Polling error:', err?.description || err?.message || err);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

main();
