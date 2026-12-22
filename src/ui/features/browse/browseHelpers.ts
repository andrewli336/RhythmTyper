import type { DateInput } from '../../../lib/utils/ui/dateFormat';

interface DatedMap {
  status?: string;
  rankedDate?: DateInput;
  qualifiedDate?: DateInput;
  lovedDate?: DateInput;
  uploadedAt?: DateInput;
}

export const getDisplayDate = (map: DatedMap, statusFilter: string): DateInput => {
  // The leaderboard view has mixed statuses, so each map shows the date it reached its own one
  const status = statusFilter === 'leaderboard' ? map.status : statusFilter;
  if (status === 'ranked' && map.rankedDate) {
    return map.rankedDate;
  }
  if (status === 'qualified' && map.qualifiedDate) {
    return map.qualifiedDate;
  }
  if (status === 'loved' && map.lovedDate) {
    return map.lovedDate;
  }
  return map.uploadedAt;
};
