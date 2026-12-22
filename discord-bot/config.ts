// The bot's settings from the environment, which .env.example lists
// A caller's UID always comes from the API

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (see discord-bot/.env.example)`);
  return value;
}

const requiredUrl = (name: string): string => required(name).replace(/\/+$/, '');

const config = {
  discordToken: required('DISCORD_TOKEN'),
  discordClientId: required('DISCORD_CLIENT_ID'),
  // Sent as x-bot-secret, matching the API's DISCORD_BOT_SECRET
  botSecret: required('DISCORD_BOT_SECRET'),

  // Only admins use admin commands, and they also get the nominator and rank manager ones
  // whatever the database says
  adminDiscordIds: (process.env.ADMIN_DISCORD_IDS || '').split(',').map(id => id.trim()).filter(Boolean),

  // The API the bot calls, and the site its links go to
  apiBaseUrl: requiredUrl('API_BASE_URL'),

  webAppUrl: requiredUrl('WEB_APP_URL')
};

export default config;
