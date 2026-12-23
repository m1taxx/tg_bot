// Central bot configuration.
// Update these values once your video guide / Mini App URL / channel are ready.

export const BOT_CONFIG = {
  // Bot username without @
  username: 'popalsya_tg_bot',

  // Telegram user IDs allowed to run /admin and receive the daily digest
  adminUserIds: [628558241],

  // Paste your HTTPS URL hosting miniapp/index.html (e.g. GitHub Pages, Cloudflare Pages,
  // or a temporary cloudflared/ngrok tunnel) to enable the "Open App" button inside the bot.
  miniAppUrl: '',

  // Paste your uploaded MP4/GIF file_id here (from Bot API) to show a video
  // together with the /start welcome message in a single message.
  welcomeVideoFileId: 'BAACAgIAAxkBAAODayxEZ5pGYYhe3Tpw5oSB9gjnRZgAAsS1AALq52FJSNh8KyPxsAE9BA',

  // Paste your uploaded MP4/GIF file_id here (from Bot API) to attach the
  // video guide to both the "🎬 Video guide" button and the 1-minute reminder.
  guideVideoFileId: '',

  // Delay (in seconds) before nudging a user who ran /start but hasn't connected yet.
  nudgeDelaySeconds: 60,

  // Send expiry reminder roughly 24 hours before trial/subscription ends.
  expiryReminderSeconds: 86400,

  // Monetization & referral rules
  trialDays: 7,
  referralBonusDays: 5,
  plans: {
    pro_1m: { id: 'pro_1m', stars: 129, days: 30 },
    pro_6m: { id: 'pro_6m', stars: 449, days: 180 },
  },
};
