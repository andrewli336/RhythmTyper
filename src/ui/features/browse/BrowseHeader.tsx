import styles from './BrowseHeader.module.css';
import { LANGUAGE_OPTIONS } from '../../../constants/uiConstants';
import type { CSSProperties, ReactNode } from 'react';
import type { RecommendedRange } from '../../../core/query/browseRequest';

interface FilterGroupProps {
  uiScale: number;
  className?: string;
  children: ReactNode;
}

interface FilterSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  uiScale: number;
  disabled: boolean;
  children: ReactNode;
}

interface FilterCheckProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  uiScale: number;
  disabled: boolean;
}

interface BrowseHeaderProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  statusFilter: string;
  setStatusFilter: (status: string) => void;
  showExplicit: boolean;
  setShowExplicit: (show: boolean) => void;
  keysFilter: string;
  setKeysFilter: (keys: string) => void;
  languageFilter: string;
  setLanguageFilter: (language: string) => void;
  sortBy: string;
  setSortBy: (sortBy: string) => void;
  favoritesOnly?: boolean;
  setFavoritesOnly: (on: boolean) => void;
  unplayedOnly?: boolean;
  setUnplayedOnly: (on: boolean) => void;
  recommendedOnly?: boolean;
  setRecommendedOnly: (on: boolean) => void;
  recommendedRange?: RecommendedRange | null;
  isLoggedIn?: boolean;
  disabled?: boolean;
  uiScale?: number;
}

// Search and filters, each control taking uiScale as a prop

const FilterGroup = ({ uiScale, className = '', children }: FilterGroupProps) => (
  <div className={`${styles.filterGroup} ${className}`} style={{ gap: `${0.5 * uiScale}rem` }}>{children}</div>
);

const FilterSelect = ({ label, value, onChange, uiScale, disabled, children }: FilterSelectProps) => (
  <FilterGroup uiScale={uiScale} className={styles.selectGroup}>
    <label className={styles.filterLabel} style={{ fontSize: `${0.9 * uiScale}rem` }}>{label}</label>
    <select
      value={value}
      onChange={(e) => !disabled && onChange(e.target.value)}
      className={styles.select}
      style={{
        padding: `${0.5 * uiScale}rem ${1 * uiScale}rem`,
        borderRadius: `${6 * uiScale}px`,
        fontSize: `${0.9 * uiScale}rem`
      }}
      disabled={disabled}
    >
      {children}
    </select>
  </FilterGroup>
);

const FilterCheck = ({ label, checked, onChange, uiScale, disabled }: FilterCheckProps) => (
  <FilterGroup uiScale={uiScale} className={styles.checkGroup}>
    <label className={styles.filterLabel} style={{ fontSize: `${0.9 * uiScale}rem` }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => !disabled && onChange(e.target.checked)}
        className={styles.checkbox}
        style={{ marginRight: `${0.5 * uiScale}rem` }}
        disabled={disabled}
      />
      {label}
    </label>
  </FilterGroup>
);

const BrowseHeader = ({
  searchQuery, setSearchQuery, statusFilter, setStatusFilter, showExplicit,
  setShowExplicit, keysFilter, setKeysFilter, languageFilter, setLanguageFilter, sortBy,
  setSortBy, favoritesOnly = false, setFavoritesOnly, unplayedOnly = false,
  setUnplayedOnly, recommendedOnly = false, setRecommendedOnly, recommendedRange = null,
  isLoggedIn = false, disabled = false, uiScale = 1.0
}: BrowseHeaderProps) => (
  <div className={styles.header} style={{ paddingTop: `${2 * uiScale}rem`, paddingBottom: `${2 * uiScale}rem` }}>
    <h1 className={styles.title} style={{ '--title-size': `${2.5 * uiScale}rem`, marginBottom: `${1.5 * uiScale}rem` } as CSSProperties}>download maps</h1>

    <div className={styles.searchContainer} style={{ marginBottom: `${1.5 * uiScale}rem` }}>
      <input
        type="text"
        placeholder="Search maps"
        value={searchQuery}
        onChange={(e) => !disabled && setSearchQuery(e.target.value)}
        className={styles.searchInput}
        style={{
          padding: `${0.75 * uiScale}rem ${1 * uiScale}rem`,
          fontSize: `${1 * uiScale}rem`,
          borderRadius: `${8 * uiScale}px`
        }}
        disabled={disabled}
      />
    </div>

    <div className={styles.filterRow} style={{ '--filter-gap': `${2 * uiScale}rem` } as CSSProperties}>
      <FilterSelect label="Status:" value={statusFilter} onChange={setStatusFilter}
        uiScale={uiScale} disabled={disabled}>
          <option value="leaderboard">Has leaderboard</option>
          <option value="all">All</option>
          <option value="ranked">Ranked</option>
          <option value="loved">Loved</option>
          <option value="qualified">Qualified</option>
          <option value="nominated">Nominated</option>
          <option value="unranked">Unranked</option>
          <option value="custom">Custom</option>
      </FilterSelect>

      <FilterSelect label="Keys:" value={keysFilter} onChange={setKeysFilter}
        uiScale={uiScale} disabled={disabled}>
          <option value="all">All keys</option>
          <option value="30">30K</option>
          <option value="40">40K</option>
          <option value="31">31K</option>
          <option value="41">41K</option>
      </FilterSelect>

      <FilterSelect label="Language:" value={languageFilter} onChange={setLanguageFilter}
        uiScale={uiScale} disabled={disabled}>
          <option value="all">All languages</option>
          {LANGUAGE_OPTIONS.map(lang => (
            <option key={lang.value} value={lang.value}>{lang.label}</option>
          ))}
      </FilterSelect>

      <FilterSelect label="Sort by:" value={sortBy} onChange={setSortBy}
        uiScale={uiScale} disabled={disabled}>
          <option value="relevance">Relevance</option>
          <option value="uploaded">Date added</option>
          <option value="plays">Plays</option>
          <option value="favorites">Favorites</option>
      </FilterSelect>

      <FilterCheck label="Show explicit" checked={showExplicit} onChange={setShowExplicit}
        uiScale={uiScale} disabled={disabled} />

      <FilterCheck
        label={`Recommended difficulty${recommendedOnly && recommendedRange
          ? ` (${((recommendedRange.min + recommendedRange.max) / 2).toFixed(2)}★)` : ''}`}
        checked={recommendedOnly} onChange={setRecommendedOnly}
        uiScale={uiScale} disabled={disabled} />

      {isLoggedIn && (
        <FilterCheck label="Favorites only" checked={favoritesOnly} onChange={setFavoritesOnly}
          uiScale={uiScale} disabled={disabled} />
      )}

      {isLoggedIn && (
        <FilterCheck label="Unplayed" checked={unplayedOnly} onChange={setUnplayedOnly}
          uiScale={uiScale} disabled={disabled} />
      )}
    </div>
  </div>
);

export default BrowseHeader;
