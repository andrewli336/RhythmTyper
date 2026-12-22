// Updates the meta tags for Discord embeds and social sharing

interface MetaTags {
  title?: string;
  description?: string;
  image?: string;
  url?: string;
  themeColor?: string;
}

// Maps and users come in both API and local shapes
export interface PageMetaData {
  map?: {
    songName?: string;
    title?: string;
    artistName?: string;
    artist?: string;
    mapper?: string;
    creator?: string;
    backgroundImageUrl?: string | null;
    backgroundImage?: string | null;
  } | null;
  difficulty?: { difficultyName?: string; name?: string } | null;
  user?: { username?: string; profilePicture?: string | null } | null;
  playerStats?: { globalRank?: number | null; pp?: number | null; playCount?: number | null } | null;
}

const DEFAULT_DESCRIPTION = 'The browser rhythm game that uses your whole keyboard! Sign up for free to download community made maps, climb the leaderboards, and hit notes to the music!';

export const updateMetaTags = ({
  title = 'Rhythm Typer',
  description = DEFAULT_DESCRIPTION,
  image = `${window.location.origin}/rt_favicon.png`,
  url = window.location.href,
  themeColor = '#8B5CF6'
}: MetaTags): void => {
  document.title = title;

  const updateOrCreateMeta = (property: string, content: string, isProperty = true): void => {
    const attribute = isProperty ? 'property' : 'name';
    let meta = document.querySelector(`meta[${attribute}="${property}"]`);

    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute(attribute, property);
      document.head.appendChild(meta);
    }

    meta.setAttribute('content', content);
  };

  updateOrCreateMeta('og:title', title);
  updateOrCreateMeta('og:description', description);
  updateOrCreateMeta('og:image', image);
  updateOrCreateMeta('og:url', url);
  updateOrCreateMeta('og:type', 'website');

  updateOrCreateMeta('twitter:card', 'summary_large_image', false);
  updateOrCreateMeta('twitter:title', title, false);
  updateOrCreateMeta('twitter:description', description, false);
  updateOrCreateMeta('twitter:image', image, false);

  updateOrCreateMeta('theme-color', themeColor, false);
};

// Per screen, without its data; anything missing uses updateMetaTags' default
const SCREEN_TAGS: Record<string, MetaTags> = {
  editor: { title: 'Editor - Rhythm Typer', description: 'Create your own custom maps!', themeColor: '#10B981' },
  leaderboards: {
    title: 'Global Leaderboards - Rhythm Typer',
    description: 'View top rankings and compete with players worldwide! Check out the best rhythm typists.',
    themeColor: '#F59E0B',
  },
  mapSelection: { description: 'Explore hundreds of maps! Find your favorite songs and challenge your typing skills.', themeColor: '#3B82F6' },
  mapInfo: { title: 'Map - Rhythm Typer', description: 'View map details and leaderboards', themeColor: '#8B5CF6' },
  profile: { description: 'View player statistics and achievements', themeColor: '#EC4899' },
  game: { description: 'Rhythm typing in progress!', themeColor: '#EF4444' },
  browse: {
    title: 'Browse Community Maps - Rhythm Typer',
    description: 'Discover and download community-created maps! Browse by popularity, difficulty, or genre.',
    themeColor: '#10B981',
  },
  menu: { themeColor: '#8B5CF6' },
};

const absoluteUrl = (url: string): string =>
  url.startsWith('http') ? url : `${window.location.origin}${url.startsWith('/') ? '' : '/'}${url}`;

export const getPageMetaTags = (screen: string, data: PageMetaData = {}): MetaTags => {
  const base = SCREEN_TAGS[screen] || SCREEN_TAGS.menu;

  if (screen === 'mapInfo' && data.map) {
    const mapName = data.map.songName || data.map.title || 'Unknown Map';
    const artist = data.map.artistName || data.map.artist || 'Unknown Artist';
    const creator = data.map.mapper || data.map.creator || 'Unknown Creator';
    const difficulty = data.difficulty?.difficultyName || data.difficulty?.name || '';
    const backgroundImageUrl = data.map.backgroundImageUrl || data.map.backgroundImage;
    return {
      ...base,
      title: `${mapName} - ${artist}${difficulty ? ` [${difficulty}]` : ''} - Rhythm Typer`,
      description: `Play "${mapName}" by ${artist}, mapped by ${creator}. ${difficulty ? `Difficulty: ${difficulty}` : ''}`,
      image: backgroundImageUrl ? absoluteUrl(backgroundImageUrl) : undefined,
    };
  }

  if (screen === 'profile' && data.user) {
    // Always ProfileScreen's API userData (App.tsx passes in profileUserData)
    const username = data.user.username || 'Player';
    const globalRank = data.playerStats?.globalRank ? `#${data.playerStats.globalRank}` : 'Unranked';
    const pp = data.playerStats?.pp ? `${Math.round(data.playerStats.pp)}pp` : '0pp';
    const playCount = data.playerStats?.playCount || 0;
    return {
      ...base,
      title: `${username} - Rhythm Typer`,
      description: `Global Rank: ${globalRank} | Performance: ${pp} | Plays: ${playCount}`,
      image: data.user.profilePicture || undefined,
    };
  }

  return base;
};
