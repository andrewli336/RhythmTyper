// How map statuses look on the client, while the list itself lives in shared/mapStatus.ts
// 'local' is a status only the client has, for maps that were never uploaded
import { MAP_STATUS, type MapStatus } from '../../shared/mapStatus';
import { COLORS } from './uiConstants';

interface StatusDisplay {
  label: string;
  color: string;
}

// What resolveStatus reads; old rows have `ranked` and no `status`
interface StatusSource {
  status?: string | null;
  ranked?: boolean;
}

export const NAMED_STATUSES: readonly MapStatus[] = [
  MAP_STATUS.RANKED,
  MAP_STATUS.QUALIFIED,
  MAP_STATUS.LOVED,
  MAP_STATUS.LOCAL,
  MAP_STATUS.CUSTOM,
];

// Has a mapset id that's worth showing
export const isOnlineStatus = (status: unknown): boolean => status !== MAP_STATUS.LOCAL;

// The status field wins when it's there, even if it holds an old value
// Anything unknown shows as unranked, so a catch-all filter can't hide a map from the library
export const resolveStatus = (map: StatusSource | null | undefined): string => {
  if (!map) return MAP_STATUS.UNRANKED;
  if (map.status) return map.status;
  return map.ranked ? MAP_STATUS.RANKED : MAP_STATUS.UNRANKED;
};

// The label is Title Case, and DOM badges upper-case it themselves
const STATUS_DISPLAY: Record<MapStatus, StatusDisplay> = {
  [MAP_STATUS.RANKED]: { label: 'Ranked', color: COLORS.statusRanked },
  [MAP_STATUS.QUALIFIED]: { label: 'Qualified', color: COLORS.statusQualified },
  [MAP_STATUS.LOVED]: { label: 'Loved', color: COLORS.statusLoved },
  [MAP_STATUS.CUSTOM]: { label: 'Custom', color: COLORS.statusCustom },
  [MAP_STATUS.LOCAL]: { label: 'Local', color: COLORS.statusLocal },
  [MAP_STATUS.UNRANKED]: { label: 'Unranked', color: COLORS.statusUnranked },
};

// Unknown or missing shows as unranked
export const getStatusDisplay = (status: string | null | undefined): StatusDisplay =>
  STATUS_DISPLAY[status as MapStatus] || STATUS_DISPLAY[MAP_STATUS.UNRANKED];

export const getStatusLabel = (status: string | null | undefined): string => getStatusDisplay(status).label;
export const getStatusColor = (status: string | null | undefined): string => getStatusDisplay(status).color;
