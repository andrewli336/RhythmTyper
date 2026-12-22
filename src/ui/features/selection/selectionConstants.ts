export const SORT_OPTIONS = [
  { value: 'name', label: 'Name' },
  { value: 'date', label: 'Date added' },
  { value: 'length', label: 'Length' },
  { value: 'bpm', label: 'BPM' },
  { value: 'difficulties', label: 'Difficulty' },
  { value: 'od', label: 'OD' }
] as const;

export type MapSortBy = typeof SORT_OPTIONS[number]['value'];

// `value` is what the API takes as ?sort=
export const BOARD_SORT_OPTIONS = [
  { value: 'score', label: 'Score' },
  { value: 'pp', label: 'PP' },
  { value: 'misses', label: 'Misses' },
  { value: 'accuracy', label: 'Accuracy' }
] as const;

export type BoardSort = typeof BOARD_SORT_OPTIONS[number]['value'];

// In unscaled pixels, so scale them with s() when you use them
export const LAYOUT_SPACING = {
  CONTENT_START: 30,        // Padding from the top of the panel
  STATUS_PILL: 25,          // Room for the status pill
  TITLE: 35,                // Room for the song title
  ARTIST: 25,               // Room for the artist name
  MAPPER: 25,               // Room for the mapper name
  BPM_LENGTH: 25,           // Room for the BPM/length line (only sometimes shown)
  AFTER_INFO: 10,           // Gap after the basic info
  DIFF_NAME: 20,            // The difficulty name with its star rating
  DIFF_STATS: 18,           // The difficulty stats row
  DIFF_BOTTOM: 10,          // Gap below the difficulty
  NO_DIFF_SPACING: 15,      // Gap when no difficulty is selected
  LEADERBOARD_TITLE: 35,    // Room for the "Leaderboard" title
  TOGGLE_HEIGHT: 30,        // How tall the toggle buttons are
  TOGGLE_MARGIN: 15         // Gap between the toggles and the leaderboard
} as const;
