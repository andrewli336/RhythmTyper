// The list of map languages, shared by the client and the server

const LANGUAGES: readonly { value: string; label: string }[] = [
  { value: 'english', label: 'English' },
  { value: 'japanese', label: 'Japanese' },
  { value: 'korean', label: 'Korean' },
  { value: 'chinese', label: 'Chinese' },
  { value: 'spanish', label: 'Spanish' },
  { value: 'french', label: 'French' },
  { value: 'german', label: 'German' },
  { value: 'italian', label: 'Italian' },
  { value: 'portuguese', label: 'Portuguese' },
  { value: 'russian', label: 'Russian' },
  { value: 'tagalog', label: 'Tagalog' },
  { value: 'instrumental', label: 'Instrumental' },
  { value: 'other', label: 'Other' }
];

const VALID_LANGUAGES: ReadonlySet<string> = new Set(LANGUAGES.map(l => l.value));

export { LANGUAGES, VALID_LANGUAGES };
