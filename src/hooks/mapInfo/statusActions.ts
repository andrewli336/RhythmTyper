import type { MapStatus } from '../../../shared/mapStatus';
import type { StatusEndpoint } from '../../core/services/apiMethods/maps';

interface StatusAction {
  endpoint: StatusEndpoint;
  status: MapStatus;
  dateField: string;
  offlineMessage: string;
  successMessage: string;
  failureMessage: string;
}

// The map info page's admin status changes, keyed by their confirm dialog
// `status` is the map's status after the change
export const STATUS_ACTIONS = {
  rank: {
    endpoint: 'rankMap',
    status: 'ranked',
    dateField: 'rankedDate',
    offlineMessage: 'Cannot rank map while offline',
    successMessage: 'Map ranked successfully!',
    failureMessage: 'Failed to rank map. Please try again.'
  },
  unrank: {
    endpoint: 'unrankMap',
    status: 'unranked',
    dateField: 'unrankedDate',
    offlineMessage: 'Cannot unrank map while offline',
    successMessage: 'Map unranked successfully!',
    failureMessage: 'Failed to unrank map. Please try again.'
  },
  qualify: {
    endpoint: 'qualifyMap',
    status: 'qualified',
    dateField: 'qualifiedDate',
    offlineMessage: 'Cannot qualify map while offline',
    successMessage: 'Map qualified successfully!',
    failureMessage: 'Failed to qualify map. Please try again.'
  },
  disqualify: {
    endpoint: 'disqualifyMap',
    status: 'unranked',
    dateField: 'disqualifiedDate',
    offlineMessage: 'Cannot disqualify map while offline',
    successMessage: 'Map disqualified successfully!',
    failureMessage: 'Failed to disqualify map. Please try again.'
  },
  love: {
    endpoint: 'loveMap',
    status: 'loved',
    dateField: 'lovedDate',
    offlineMessage: 'Cannot set map as loved while offline',
    successMessage: 'Map loved successfully!',
    failureMessage: 'Failed to love map. Please try again.'
  },
  unlove: {
    endpoint: 'unloveMap',
    status: 'unranked',
    dateField: 'unlovedDate',
    offlineMessage: 'Cannot remove loved status while offline',
    successMessage: 'Map unloved successfully!',
    failureMessage: 'Failed to unlove map. Please try again.'
  }
} as const satisfies Record<string, StatusAction>;

export type StatusActionKey = keyof typeof STATUS_ACTIONS;
