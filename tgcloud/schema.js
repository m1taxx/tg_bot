import { table, integer, text, index, sql } from 'sdk/db';

// NOTE: Telegram Serverless SQLite does not use foreign keys.
// Isolation is strictly enforced in every query by owner_user_id / business_connection_id.

export const users = table(
  'users',
  {
    userId: integer('user_id').primaryKey(),
    userChatId: integer('user_chat_id').notNull(),
    businessConnectionId: text('business_connection_id'),
    isEnabled: integer('is_enabled').notNull().default(0),
    lang: text('lang').notNull().default('ru'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
    updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),

    // Monetization & referral fields
    plan: text('plan').notNull().default('free'),
    subscriptionStartedAt: integer('subscription_started_at'),
    subscriptionUntil: integer('subscription_until'),
    expiryRemindedUntil: integer('expiry_reminded_until'),
    trialUsed: integer('trial_used').notNull().default(0),
    referredBy: integer('referred_by'),
    referralRewarded: integer('referral_rewarded').notNull().default(0),

    // Anti-typo filter: minimum character change count required to trigger edit alert
    minEditDiffChars: integer('min_edit_diff_chars').notNull().default(3),

    // Onboarding reminder flag (prevents duplicate nudges)
    nudgeSent: integer('nudge_sent').notNull().default(0),

    // Notification toggle settings
    notifyDeleted: integer('notify_deleted').notNull().default(1),
    notifyEdited: integer('notify_edited').notNull().default(1),
    notifyBulkDelete: integer('notify_bulk_delete').notNull().default(1),
    notifyProfileChange: integer('notify_profile_change').notNull().default(1),
    notifySelfDeleted: integer('notify_self_deleted').notNull().default(0),
  },
  (t) => [
    index('idx_users_business_conn').on(t.businessConnectionId),
  ]
);

export const messages = table(
  'messages',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ownerUserId: integer('owner_user_id').notNull(),
    businessConnectionId: text('business_connection_id').notNull(),
    chatId: integer('chat_id').notNull(),
    messageId: integer('message_id').notNull(),
    replyToMessageId: integer('reply_to_message_id'),
    senderId: integer('sender_id'),
    senderName: text('sender_name'),
    text: text('text'),
    previousText: text('previous_text'),
    mediaType: text('media_type'),
    fileId: text('file_id'),
    timestamp: integer('timestamp').notNull(),
    isDeleted: integer('is_deleted').notNull().default(0),
    deletedAt: integer('deleted_at'),
    editedCount: integer('edited_count').notNull().default(0),
    isSavedMedia: integer('is_saved_media').notNull().default(0),
    localMediaPath: text('local_media_path'),
  },
  (t) => [
    index('idx_messages_lookup').on(t.businessConnectionId, t.chatId, t.messageId),
    index('idx_messages_owner_stats').on(t.ownerUserId, t.isDeleted, t.timestamp),
    index('idx_messages_owner_chat_ts').on(t.ownerUserId, t.chatId, t.timestamp),
    index('idx_messages_timestamp').on(t.timestamp),
  ]
);

export const vipChats = table(
  'vip_chats',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ownerUserId: integer('owner_user_id').notNull(),
    chatId: integer('chat_id').notNull(),
    label: text('label'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    index('idx_vip_owner_chat').on(t.ownerUserId, t.chatId),
  ]
);

export const contactProfiles = table(
  'contact_profiles',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ownerUserId: integer('owner_user_id').notNull(),
    contactUserId: integer('contact_user_id').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    username: text('username'),
    updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    index('idx_contact_profiles_lookup').on(t.ownerUserId, t.contactUserId),
  ]
);

// Tracks completed Telegram Stars payments (idempotency via charge_id + admin analytics)
export const payments = table(
  'payments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    planId: text('plan_id').notNull(),
    starsAmount: integer('stars_amount').notNull(),
    days: integer('days').notNull(),
    chargeId: text('charge_id').notNull(),
    paidAt: integer('paid_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    index('idx_payments_charge').on(t.chargeId),
    index('idx_payments_paid_at').on(t.paidAt),
  ]
);

// Survives /delete_my_data so users cannot abuse free 7-day trials or re-trigger referrals
export const trialClaims = table('trial_claims', {
  userId: integer('user_id').primaryKey(),
  trialClaimedAt: integer('trial_claimed_at'),
  referralUsedAt: integer('referral_used_at'),
});

// Small key-value store for scheduled job state (e.g. last daily digest date)
export const botState = table('bot_state', {
  key: text('key').primaryKey(),
  value: text('value'),
  updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),
});
