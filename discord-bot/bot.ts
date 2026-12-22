// Load .env first, because config.ts reads the environment as soon as it loads
import 'dotenv/config';
import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } from 'discord.js';
import type { ChatInputCommandInteraction, SlashCommandStringOption } from 'discord.js';
import config from './config';

type Interaction = ChatInputCommandInteraction;
type Role = 'isAdmin' | 'isRankManager' | 'isNominator';

interface Permissions {
  uid: string;
  isAdmin: boolean;
  isRankManager: boolean;
  isNominator: boolean;
}

// Every API body the bot reads, merged into one type
interface ApiBody {
  success?: boolean;
  error?: string;
  user?: Permissions;
  nominationCount?: number;
  qualified?: boolean;
  title?: string;
  offsetMs?: number;
  changed?: boolean;
  previousMs?: number;
  summary?: { username: string };
}

interface ApiResult {
  response: Response;
  data: ApiBody;
}

const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  // Replies repeat map titles and API errors, so never let them ping anyone
  allowedMentions: { parse: [] },
});

// POST when there's a body, otherwise GET
async function callApi(endpoint: string, body?: object): Promise<ApiResult> {
  const response = await fetch(`${config.apiBaseUrl}${endpoint}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      'X-Bot-Secret': config.botSecret,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  // A proxy error page isn't JSON
  const text = await response.text();
  let data: ApiBody;
  try {
    data = JSON.parse(text) as ApiBody;
  } catch {
    data = { error: text || `HTTP ${response.status}` };
  }
  return { response, data };
}

const permissionCache = new Map<string, { permissions: Permissions; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000;

// The linked account's permissions, cached
// Null when there's no linked account or the lookup failed
async function getUserPermissions(discordId: string): Promise<Permissions | null> {
  const cached = permissionCache.get(discordId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return cached.permissions;
  }

  try {
    const { response, data } = await callApi(`/getUserByDiscordId/${discordId}`);
    if (response.ok && data.user) {
      const permissions: Permissions = {
        uid: data.user.uid, isAdmin: data.user.isAdmin,
        isRankManager: data.user.isRankManager, isNominator: data.user.isNominator
      };
      permissionCache.set(discordId, { permissions, timestamp: Date.now() });
      return permissions;
    }
  } catch (error) {
    console.error(error);
  }
  return null;
}

// Admins from the config always pass, so a broken lookup can't lock them out
async function hasRole(discordId: string, roles: readonly Role[]): Promise<boolean> {
  if (config.adminDiscordIds.includes(discordId)) return true;
  const perms = await getUserPermissions(discordId);
  return roles.some(role => perms?.[role]);
}

// A guard replies 'Unauthorized' and returns false when `allowed` says no to the caller
type Guard = (interaction: Interaction) => Promise<boolean>;
const guard = (allowed: (discordId: string) => boolean | Promise<boolean>): Guard => async (interaction) => {
  if (await allowed(interaction.user.id)) return true;
  await interaction.reply({ content: 'Unauthorized', ephemeral: true });
  return false;
};
const requireAdmin = guard(discordId => config.adminDiscordIds.includes(discordId));
const requireCanManageRankers = guard(discordId => hasRole(discordId, ['isAdmin', 'isRankManager']));
const requireCanNominate = guard(discordId => hasRole(discordId, ['isAdmin', 'isRankManager', 'isNominator']));

// Call before deferReply, since it may reply privately
// The API finds the caller from their Discord id itself, so this only gives an unlinked caller a clear reply
async function resolveCallerUid(interaction: Interaction): Promise<string | null> {
  const perms = await getUserPermissions(interaction.user.id);
  if (!perms?.uid) {
    await interaction.reply({
      ephemeral: true,
      content: 'Your Discord account is not linked to a Rhythm Typer account.'
    });
    return null;
  }
  return perms.uid;
}

const mapUrl = (mapsetId: string | null) => `${config.webAppUrl}/map/${mapsetId}`;
const succeeded = ({ response, data }: ApiResult) => response.ok && data.success;
const failed = (what: string, data: ApiBody) => `Failed to ${what}: ${data.error || 'Unknown error'}`;

// Defers, then edits the reply to whatever `work` returns, or to the error it throws
async function deferred(interaction: Interaction, work: () => Promise<string>) {
  await interaction.deferReply();
  try {
    await interaction.editReply({ content: await work() });
  } catch (error) {
    console.error(error);
    await interaction.editReply({ content: `Error: ${(error as Error).message}` });
  }
}

// The commands that move a mapset through ranking, sent as { discordId, mapsetId }
function mapsetCommand(endpoint: string, verb: string, gerund: string, check: Guard | null) {
  return async function (interaction: Interaction) {
    if (check && !await check(interaction)) return;

    await deferred(interaction, async () => {
      const mapsetId = interaction.options.getString('mapsetid');
      console.log(`${gerund} map ${mapsetId} for Discord user ${interaction.user.id}`);
      const { response, data } = await callApi(endpoint, { discordId: interaction.user.id, mapsetId });
      if (succeeded({ response, data })) {
        const tally = data.nominationCount === undefined ? ''
          : ` (${data.nominationCount}/2 nominations)${data.qualified ? ' (auto qualified)' : ''}`;
        return `Successfully ${verb} map!${tally}\n${mapUrl(mapsetId)}`;
      }
      if (response.status === 404) return 'No valid mapset id found';
      return failed(`${verb} map`, data);
    });
  };
}

const mapsetIdOption = (opt: SlashCommandStringOption) => opt.setName('mapsetid').setDescription('ID').setRequired(true);
const rankPermsCommandBuilder = (name: string, description: string) => new SlashCommandBuilder()
  .setName(name)
  .setDescription(description)
  .addStringOption(opt => opt.setName('discordid').setDescription('ID').setRequired(true))
  .addStringOption(opt => opt.setName('firebaseuid').setDescription('UID').setRequired(true));

// [name, description, endpoint, verb, gerund, guard]
const MAPSET_COMMANDS: readonly (readonly [name: string, description: string, endpoint: string, verb: string, gerund: string, guard: Guard | null])[] = [
  // BNs nominate, and rank managers rank
  ['rank', 'Rank a map', '/rankMap', 'ranked', 'Ranking', requireCanManageRankers],
  // No guard on qualify here, since the server checks for admin itself
  ['qualify', 'Qualify a map', '/qualifyMap', 'qualified', 'Qualifying', null],
  ['nominate', 'Nominate a map', '/nominateMap', 'nominated', 'Nominating', requireCanNominate],
  ['disqualify', 'Disqualify a map', '/disqualifyMap', 'disqualified', 'Disqualifying', requireCanNominate],
  // Only admins can love a map that isn't unranked, and the server checks that
  ['love', 'Make a map loved', '/loveMap', 'loved', 'Loving', requireCanManageRankers],
];

const commands = [
  ...MAPSET_COMMANDS.map(([name, description]) => new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .addStringOption(mapsetIdOption)),
  new SlashCommandBuilder()
    .setName('offset')
    .setDescription('Show or set the online offset of a ranked/loved map')
    .addStringOption(mapsetIdOption)
    .addIntegerOption(opt => opt.setName('ms').setDescription('New offset in ms, -500 to 500')
      .setMinValue(-500).setMaxValue(500)),
  rankPermsCommandBuilder('giverankperms', 'Give perms'),
  rankPermsCommandBuilder('revokerankperms', 'Revoke perms'),
  new SlashCommandBuilder()
    .setName('banuser')
    .setDescription('Ban a user')
    .addStringOption(opt => opt.setName('firebaseuid').setDescription('UID').setRequired(true)),
];

const rest = new REST({ version: '10' }).setToken(config.discordToken);

async function registerCommands() {
  try {
    console.log('Started refreshing application (/) commands.');
    await rest.put(Routes.applicationCommands(config.discordClientId), { body: commands });
    console.log('Successfully reloaded application (/) commands.');
  } catch (error) {
    console.error(error);
  }
}

// The online offset uses the same sign as the in-game audio offset (positive moves notes later)
const formatMs = (ms: number) => `${ms > 0 ? '+' : ''}${ms}ms`;

async function handleOffsetCommand(interaction: Interaction) {
  if (!await requireCanManageRankers(interaction)) return;

  await deferred(interaction, async () => {
    const mapsetId = interaction.options.getString('mapsetid');
    const offsetMs = interaction.options.getInteger('ms');
    console.log(`Online offset ${offsetMs ?? '(read)'} on ${mapsetId} for Discord user ${interaction.user.id}`);
    const { response, data } = await callApi('/setOnlineOffset', {
      discordId: interaction.user.id,
      mapsetId,
      ...(offsetMs !== null && { offsetMs }),
    });

    if (succeeded({ response, data })) {
      const prefix = `Online offset for **${data.title}**`;
      let msg;
      if (offsetMs === null) msg = `${prefix}: ${formatMs(data.offsetMs!)}`;
      else if (!data.changed) msg = `${prefix} is already ${formatMs(data.offsetMs!)}`;
      else msg = `${prefix}: ${formatMs(data.offsetMs!)} (was ${formatMs(data.previousMs!)})`;
      return `${msg}\n${mapUrl(mapsetId)}`;
    }
    if (response.status === 404) return 'No valid mapset id found';
    return failed('set online offset', data);
  });
}

// give sends the target's Discord id so the server can link it, but revoke doesn't
interface RankPermsOptions {
  includeDiscordId: boolean;
  logVerb: string;
  successVerb: string;
  failVerb: string;
}

function rankPermsCommand(endpoint: string, { includeDiscordId, logVerb, successVerb, failVerb }: RankPermsOptions) {
  return async function (interaction: Interaction) {
    if (!await requireCanManageRankers(interaction)) return;

    const callerUid = await resolveCallerUid(interaction);
    if (!callerUid) return;

    await deferred(interaction, async () => {
      const targetDiscordId = interaction.options.getString('discordid');
      const targetUid = interaction.options.getString('firebaseuid');
      console.log(`${logVerb} ${targetUid} (Discord: ${targetDiscordId})`);
      // discordId names the target here, so the caller goes in callerDiscordId
      const body: { callerDiscordId: string; targetUid: string | null; discordId?: string | null } = {
        callerDiscordId: interaction.user.id, targetUid,
      };
      if (includeDiscordId) body.discordId = targetDiscordId;
      const result = await callApi(endpoint, body);

      if (!succeeded(result)) return failed(`${failVerb} ranking permissions`, result.data);
      // So the permission change takes effect right away
      permissionCache.delete(targetDiscordId!);
      return `Successfully ${successVerb} user with Discord ID ${targetDiscordId} (UID: ${targetUid})!`;
    });
  };
}

async function handleBanUserCommand(interaction: Interaction) {
  if (!await requireAdmin(interaction)) return;

  const callerUid = await resolveCallerUid(interaction);
  if (!callerUid) return;

  await deferred(interaction, async () => {
    const targetUid = interaction.options.getString('firebaseuid');
    console.log(`Banning user ${targetUid} by ${callerUid} (Discord: ${interaction.user.id})`);
    const { response, data } = await callApi('/banUser', { discordId: interaction.user.id, targetUserId: targetUid });

    if (succeeded({ response, data })) return `Successfully banned user **${data.summary!.username}**!`;
    if (response.status === 429) return `**Rate limit exceeded!**\n${data.error}`;
    return failed('ban user', data);
  });
}

const commandHandlers: Partial<Record<string, (interaction: Interaction) => Promise<void>>> = {
  ...Object.fromEntries(MAPSET_COMMANDS.map(([name, , endpoint, verb, gerund, check]) =>
    [name, mapsetCommand(endpoint, verb, gerund, check)])),
  offset: handleOffsetCommand,
  giverankperms: rankPermsCommand('/giveRankPerms', {
    includeDiscordId: true, logVerb: 'Giving BN role to', successVerb: 'gave ranking permissions to', failVerb: 'give',
  }),
  revokerankperms: rankPermsCommand('/revokeRankPerms', {
    includeDiscordId: false, logVerb: 'Revoking BN role from', successVerb: 'revoked ranking permissions from', failVerb: 'revoke',
  }),
  banuser: handleBanUserCommand,
};

client.once('ready', async () => {
  console.log(`Logged in as ${client.user!.tag}`);
  await registerCommands();
});

// A handler can still reject, for example on an expired interaction, which would take the bot down
client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;

  try {
    await commandHandlers[interaction.commandName]?.(interaction);
  } catch (error) {
    console.error(error);
  }
});

client.login(config.discordToken).catch((error) => {
  console.error(error);
  process.exit(1);
});
