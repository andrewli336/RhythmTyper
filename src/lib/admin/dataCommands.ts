// The admin CSV downloads (reference: adminDebug.ts)

import { downloadFile } from '../utils/downloadFile';
import { adminRequest } from './adminCommon';

// A row of an admin CSV report, the way the server sends it
type CsvRow = Record<string, unknown>;
// [header, row => value, quoted?]
type CsvColumn = readonly [string, (row: CsvRow) => unknown, boolean?];

const today = (): string => new Date().toISOString().split('T')[0];

// columns: [header, row => value], with quoted columns wrapped in quotes
function downloadCsv(name: string, rows: CsvRow[], columns: readonly CsvColumn[]): CsvRow[] {
  const cell = (value: unknown, quoted: boolean | undefined): unknown => (quoted ? `"${value}"` : value);
  const csv = [columns.map(([header]) => header).join(','),
    ...rows.map((row) => columns.map(([, get, quoted]) => cell(get(row), quoted)).join(','))].join('\n');
  downloadFile(new Blob([csv], { type: 'text/csv' }), `${name}-${today()}.csv`);
  console.log(`Downloaded ${rows.length} rows`);
  return rows;
}

const field = (name: string, quoted = false): CsvColumn => [name, (row) => row[name], quoted];

async function getOnlineStats(): Promise<CsvRow[]> {
  // The server keeps and returns at most 90 days
  const { data } = await adminRequest<{ data: CsvRow[] }>('/admin/getOnlineStats?days=90');
  console.log('Online counts for the last 90 days, which is all the server keeps');
  return downloadCsv('online-stats', data, [
    ['date', (d) => new Date(d.timestamp as string | number).toLocaleString()],
    field('onlineCount'),
    field('hourOfDay'),
    ['dayOfWeek', (d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.dayOfWeek as number]],
    ['dateStr', (d) => d.date],
  ]);
}

async function getTopPPScores(): Promise<CsvRow[]> {
  const { data } = await adminRequest<{ data: CsvRow[] }>('/admin/getTopPPScores');
  return downloadCsv('top-100-pp-scores', data, [
    field('rank'), field('username', true), field('mapTitle', true), field('mapArtist', true),
    field('difficultyName', true), field('pp'), field('accuracy'), field('score'),
    field('maxCombo'), field('grade'), field('mods', true), field('playedAt'),
  ]);
}

// How the pp record rose over time, from ranked scores of unbanned players (what the boards count)
async function getPPHistory(): Promise<CsvRow[]> {
  const { data } = await adminRequest<{ data: CsvRow[] }>('/admin/getPPHistory');
  return downloadCsv('pp-records', data, [
    field('playedAt'), field('pp'), field('username', true), field('mapTitle', true),
    field('difficultyName', true), field('accuracy'), field('grade'), field('mods', true),
  ]);
}

export { getOnlineStats, getTopPPScores, getPPHistory };
