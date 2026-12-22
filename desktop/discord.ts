// "Playing Rhythm Typer" on the player's Discord profile, through the Discord app on their computer
// The id is the official "Rhythm Typer" application in the Discord Developer Portal, whose
// Rich Presence art has the image named "logo"
import { Client } from '@xhayper/discord-rpc';

const DISCORD_CLIENT_ID = '1584796234340630580';
// Discord may be closed when the app starts, or quit later, so keep trying now and then
const RETRY_MS = 60 * 1000;

export interface Activity {
  details: string;
  state: string;
}

let client: Client | null = null;
let ready = false;
let wanted: Activity | null = null;
let since = 0;

function apply(): void {
  if (!client?.user || !ready) return;
  const request = wanted
    ? client.user.setActivity({
      details: wanted.details,
      state: wanted.state || undefined,
      startTimestamp: since,
      largeImageKey: 'logo',
      largeImageText: 'Rhythm Typer',
    })
    : client.user.clearActivity();
  // A status that didn't go through only costs the status
  request.catch((error: unknown) => console.error(error));
}

function connect(): void {
  if (!client || ready) return;
  client.login().catch(() => {
    // Discord isn't running, so try again later
    setTimeout(connect, RETRY_MS);
  });
}

export function startDiscord(): void {
  if (!DISCORD_CLIENT_ID) return;
  client = new Client({ clientId: DISCORD_CLIENT_ID });
  client.on('ready', () => {
    ready = true;
    apply();
  });
  client.on('disconnected', () => {
    ready = false;
    setTimeout(connect, RETRY_MS);
  });
  connect();
}

// null clears it, as when a map ends
export function setDiscordActivity(activity: Activity | null): void {
  // The timer restarts only for a new map, not when the same one is sent again
  if (activity && (activity.details !== wanted?.details || activity.state !== wanted?.state)) since = Date.now();
  wanted = activity;
  apply();
}
