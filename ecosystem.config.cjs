// pm2 configuration for running Popalsya bot 24/7 on a VPS
// Usage:
//   BOT_TOKEN="YOUR_TOKEN" pm2 start ecosystem.config.cjs
//   pm2 save && pm2 startup

module.exports = {
  apps: [
    {
      name: 'popalsya-bot',
      script: 'local/run.mjs',
      node_args: '--import ./local/register.mjs',
      // Keep strictly 1 instance: long-polling getUpdates conflicts on duplicates
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '256M',
      restart_delay: 3000,
      env: {
        NODE_ENV: 'production',
        LOCAL_DB_PATH: './data/bot.sqlite',
      },
    },
  ],
};
