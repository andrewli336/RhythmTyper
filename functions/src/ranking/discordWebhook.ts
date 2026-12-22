// Posts to Discord when a map gets ranked or qualified

// The map details an announcement uses (difficulty names, stars, OD, length)
interface AnnouncedMap {
  difficulties?: unknown;
}

interface AnnouncedDifficulty {
  name: string;
  starRating?: number | null;
  overallDifficulty?: number | null;
  length?: number | null;
}

interface Nomination {
  nominatorUsername?: string | null;
}

// Only the role ping may ping, or a difficulty named @everyone would, and Discord
// rejects messages over 2000 characters, which long difficulty lists really hit
function webhookBody(message: string, roleId: string | undefined): string {
  const content = message.length > 2000 ? `${message.slice(0, 1997)}...` : message;
  return JSON.stringify({
    content,
    allowed_mentions: { parse: [], roles: roleId ? [roleId] : [] },
  });
}

const formatLength = (seconds: number | null | undefined): string => {
  if (!seconds && seconds !== 0) return '?:??';
  const mins = Math.floor(seconds! / 60);
  const secs = Math.floor(seconds! % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const formatNominators = (nominations: Nomination[] | null | undefined): string | null => {
  if (!nominations || !Array.isArray(nominations) || nominations.length === 0) {
    return null;
  }
  const names = nominations.map(n => n.nominatorUsername || 'Unknown').slice(0, 2);
  return `Nominated by ${names.join(' and ')}`;
};

// Never throws, because a failing webhook shouldn't stop the map being ranked
async function postMapNotification(
  webhookUrl: string | null | undefined, roleId: string | undefined, headline: string,
  nominations: Nomination[] | null | undefined, mapData: AnnouncedMap | null | undefined,
): Promise<void> {
  if (!webhookUrl) return;
  try {
    let message = roleId ? `<@&${roleId}> ${headline}` : headline;
    const nominatorLine = formatNominators(nominations);
    if (nominatorLine) message += `\n${nominatorLine}`;

    const difficulties: AnnouncedDifficulty[] = Array.isArray(mapData?.difficulties) ? mapData.difficulties : [];
    if (difficulties.length > 0) message += '\n';
    for (const diff of difficulties) {
      const stars = diff.starRating?.toFixed(2) || '?';
      const od = diff.overallDifficulty ?? '?';
      message += `\n${diff.name}: ${stars} stars, OD ${od}, ${formatLength(diff.length)}`;
    }

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: webhookBody(message, roleId)
    });
    if (!response.ok) console.error(new Error(`Discord webhook ${response.status} ${response.statusText}`));
  } catch (error) {
    console.error(error);
  }
}

const mappedBy = (mapperName: string | null | undefined): string => (mapperName ? ` (mapped by ${mapperName})` : '');

function sendRankNotification(
  webhookUrl: string | null | undefined, mapUrl: string, rankedCount: number | null = null,
  mapperName: string | null = null, nominations: Nomination[] | null = null, mapData: AnnouncedMap | null = null,
): Promise<void> {
  const headline = rankedCount
    ? `Newly ranked map #${rankedCount}: ${mapUrl}${mappedBy(mapperName)}`
    : `New map ranked! ${mapUrl}${mappedBy(mapperName)}`;
  return postMapNotification(webhookUrl, process.env.DISCORD_RANKED_ROLE_ID, headline, nominations, mapData);
}

function sendQualifyNotification(
  webhookUrl: string | null | undefined, mapUrl: string, mapperName: string | null = null,
  nominations: Nomination[] | null = null, mapData: AnnouncedMap | null = null,
): Promise<void> {
  const headline = `Newly qualified map: ${mapUrl}${mappedBy(mapperName)}`;
  return postMapNotification(webhookUrl, process.env.DISCORD_QUALIFIED_ROLE_ID, headline, nominations, mapData);
}

export {
  sendRankNotification,
  sendQualifyNotification
};
