// A row matches when every typed word is in its label, keywords or section title
// Custom sections, like keybinds and keyboard, match as a whole

const words = (query: string): string[] => query.toLowerCase().split(/\s+/).filter(Boolean);
const matchesAll = (terms: string[], ...texts: (string | undefined)[]): boolean => {
  const haystack = texts.filter(Boolean).join(' ').toLowerCase();
  return terms.every((term) => haystack.includes(term));
};

// Returns the sections and rows to draw, or all of them for an empty query
interface SearchableRow { keywords?: string }
type SearchableSection =
  | { title: string; keywords?: string; custom?: undefined; rows: readonly SearchableRow[] }
  | { title: string; keywords?: string; custom: string; rows?: undefined };
type RowOf<S> = S extends { rows: readonly (infer R)[] } ? R : never;

export function filterSections<S extends SearchableSection>(
  sections: readonly S[], query: string, labelOf: (row: RowOf<S>) => string,
): readonly S[] {
  const terms = words(query);
  if (terms.length === 0) return sections;
  return sections.flatMap((section) => {
    if (section.custom) return matchesAll(terms, section.title, section.keywords) ? [section] : [];
    const rows = (section.rows as readonly RowOf<S>[]).filter((row) => matchesAll(terms, section.title, labelOf(row), (row as SearchableRow).keywords));
    return rows.length > 0 ? [{ ...section, rows } as S] : [];
  });
}

// The footer (Reset all, Export, Import) shows with no query or when the query looks for it
const FOOTER_WORDS = 'reset all default export import backup file';
export function footerMatches(query: string): boolean {
  const terms = words(query);
  return terms.length === 0 || matchesAll(terms, FOOTER_WORDS);
}
