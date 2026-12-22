import { useState, useEffect, memo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getPanelYPosition } from '../uiScaling';
import { audioManager } from "../../core/managers/audioManager";
import navigationStack from '../../core/navigation/navigationStack';
import { useEscapeToBack } from '../../hooks/navigation/useEscapeToBack';
import { rankingsQuery } from '../../core/query/leaderboards';
import TopBar from '../shared/TopBar';
import LoginModal from '../shared/LoginModal';
import { COUNTRIES } from '../../lib/utils/locations';
import styles from '../features/leaderboard/LeaderboardScreen.module.css';
import { Icon } from '../shared/Icon';
import PlayersTable from '../features/leaderboard/PlayersTable';
import TopPlaysTable from '../features/leaderboard/TopPlaysTable';
import CountriesTable from '../features/leaderboard/CountriesTable';
import UserSearch from '../features/leaderboard/UserSearch';
import LeaderboardPagination from '../features/leaderboard/LeaderboardPagination';
import type { CountryBoardRow, PlayersBoardRow, RankingsPage, TopPlayRow } from '../../core/query/leaderboards';
import type { SessionUser } from '../../core/services/auth';
import type { NavigateTo, GoBack } from '../../hooks/navigation/useNavigation';
import type { NavigationParams } from '../../core/navigation/navigationStack';
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';

// The plain sort buttons, since top plays has its own checkbox
const SORTS = [['totalPP', 'Performance'], ['rankedScore', 'Ranked score'], ['countries', 'Country']] as const;

interface LeaderboardScreenProps {
  onNavigate: NavigateTo;
  goBack: GoBack;
  user: SessionUser | null;
  navigationData: NavigationParams | null;
}

function LeaderboardScreen({ onNavigate, goBack, user, navigationData }: LeaderboardScreenProps) {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } = useKeyboardCustomization();
  const getInitialStateFromURL = () => {
    const params = new URLSearchParams(window.location.search);
    const page = navigationData?.page || parseInt(params.get('page') as string) || 1;
    return {
      page: Math.min(Math.max(page, 1), 10),
      country: navigationData?.country || params.get('country') || 'all',
      sort: navigationData?.sort || params.get('sort') || 'totalPP'
    };
  };

  const [initialState] = useState(getInitialStateFromURL);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const [selectedCountry, setSelectedCountry] = useState(initialState.country);
  const [sortBy, setSortBy] = useState(initialState.sort);
  const [currentPage, setCurrentPage] = useState(initialState.page);
  const [uniquePlayers, setUniquePlayers] = useState(false);

  // The board for the filters on screen, refreshed after writes (see core/query/invalidate.ts)
  // The old rows stay dimmed while a new page loads
  const query = rankingsQuery({ country: selectedCountry, sort: sortBy, page: currentPage, unique: uniquePlayers });
  // The three boards have different keys, but their pages all have the same shape
  const board = useQuery<RankingsPage, Error, RankingsPage, readonly unknown[]>({
    ...query,
    // Old rows stay up only for the same kind of board, since player rows aren't top plays or countries
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === query.queryKey[1] ? previous : undefined,
  });
  const totalPages = board.data?.pages ?? 10;
  const loading = board.isPending || board.isPlaceholderData;
  const error = board.error ? (board.error.message || 'Failed to load leaderboard') : null;
  const rows = board.data?.rows ?? [];
  // The sort decides which board it is, and so which shape the rows have
  const topPlays = (sortBy === 'topPlays' ? rows : []) as TopPlayRow[];
  const countryLeaderboard = (sortBy === 'countries' ? rows : []) as CountryBoardRow[];
  const topPlayers = (sortBy !== 'topPlays' && sortBy !== 'countries' ? rows : []) as PlayersBoardRow[];

  // If a board reports its total, a page past the end goes to the last page instead
  useEffect(() => {
    if (board.data && !board.isPlaceholderData && currentPage > board.data.pages) {
      setCurrentPage(board.data.pages);
    }
  }, [board.data, board.isPlaceholderData, currentPage]);

  // The player whose rank or pp you clicked to get here (rankingsTarget)
  const focusUserId = (navigationData?.focusUserId as string | undefined) || null;

  // Paging and filters are kept on this screen's stack entry, which gets replaced in place
  const updateURL = (page: number, country: string, sort: string) => {
    navigationStack.replaceParams({ page, country, sort });
  };

  // Keeps this board's filters so coming back puts you on the same page
  const openProfile = (userId: string) => {
    onNavigate('profile', {
      userId, sort: sortBy, country: selectedCountry, page: currentPage
    });
  };

  useEscapeToBack(goBack);

  // Alphabetical, with the player's own country first
  const countries = [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name));
  const ownIndex = countries.findIndex(c => c.code === user?.profile?.country);
  if (ownIndex > 0) countries.unshift(...countries.splice(ownIndex, 1));

  const handleCountryChange = (country: string) => {
    setSelectedCountry(country);
    setCurrentPage(1);
    updateURL(1, country, sortBy);
  };

  const handleSortChange = (sort: string, countryOverride: string | null = null) => {
    const country = countryOverride !== null ? countryOverride : selectedCountry;
    setSortBy(sort);
    setCurrentPage(1);
    updateURL(1, country, sort);
  };

  const goToPage = (page: number) => {
    if (page >= 1 && page <= totalPages && page !== currentPage && !loading) {
      setCurrentPage(page);
      updateURL(page, selectedCountry, sortBy);
    }
  };

  const hasData = topPlayers.length > 0 || topPlays.length > 0 || countryLeaderboard.length > 0;
  if (loading && !hasData) {
    return (
      <div className={styles.container} style={{ paddingTop: `${getPanelYPosition()}px` }}>
        <div className={styles.header}>
          <button
            className={styles.backButton}
            onClick={() => {
              audioManager.playButtonsound();
              goBack();
            }}
          >
            <Icon name="arrow-left" size={16} /> Back
          </button>
          <h1 className={styles.title}>rankings</h1>
        </div>
        <div className={styles.loading}>Loading leaderboard...</div>
      </div>
    );
  }

  return (
    <>
      <TopBar onColorSkinOpen={openColorSkin} onCustomLayoutOpen={openCustomLayout}
        onNavigate={onNavigate}
        onAuthOpen={() => setShowLoginModal(true)}
        currentScreen="leaderboards"
        user={user}
      />
      {keyboardModals}
      <div className={styles.container} style={{ paddingTop: `${getPanelYPosition()}px` }}>
        <div className={styles.header}>
          <h1 className={styles.title}>rankings</h1>
        </div>

      <div className={styles.filtersContainer}>
        <div className={styles.filters}>
          <UserSearch onNavigate={onNavigate} />

          <div className={styles.filterGroup}>
            <label className={styles.filterLabel}>Country</label>
            <select
              className={styles.filterSelect}
              value={selectedCountry}
              onChange={(e) => handleCountryChange(e.target.value)}
              disabled={sortBy === 'topPlays' || sortBy === 'countries'}
              style={{ opacity: (sortBy === 'topPlays' || sortBy === 'countries') ? 0.5 : 1 }}
            >
              <option value="all">All Countries</option>
              {countries.map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterGroup}>
            <label className={styles.filterLabel}>Sort by</label>
            <div className={styles.sortButtons}>
              {SORTS.map(([sort, label]) => (
                <button
                  key={sort}
                  className={`${styles.sortButton} ${sortBy === sort ? styles.sortButtonActive : ''}`}
                  onClick={() => handleSortChange(sort)}
                >
                  {label}
                </button>
              ))}
              <button
                className={`${styles.sortButton} ${sortBy === 'topPlays' ? styles.sortButtonActive : ''}`}
                onClick={() => handleSortChange('topPlays')}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                Top plays
                {sortBy === 'topPlays' && (
                  <label
                    onClick={(e) => e.stopPropagation()}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer', fontSize: '11px', color: 'inherit', marginLeft: '0.25rem' }}
                  >
                    <input
                      type="checkbox"
                      checked={uniquePlayers}
                      onChange={() => {
                        setUniquePlayers(!uniquePlayers);
                        setCurrentPage(1);
                      }}
                      style={{ accentColor: 'var(--accent-primary-hover)', width: '13px', height: '13px', cursor: 'pointer' }}
                    />
                    Unique
                  </label>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className={styles.leaderboardContainer} style={loading ? { opacity: 0.5, pointerEvents: 'none' } : {}}>
        {sortBy === 'countries' ? (
          <CountriesTable
            countries={countryLeaderboard}
            onSelectCountry={(countryCode) => {
              setSelectedCountry(countryCode);
              handleSortChange('totalPP', countryCode);
            }}
          />
        ) : sortBy === 'topPlays' ? (
          <TopPlaysTable
            plays={topPlays}
            loading={loading}
            user={user}
            onNavigate={onNavigate}
            onOpenProfile={openProfile}
          />
        ) : (
          <PlayersTable
            players={topPlayers}
            loading={loading}
            error={error}
            user={user}
            onOpenProfile={openProfile}
            sortBy={sortBy}
            focusUserId={focusUserId}
          />
        )}

        {!loading && (
          <LeaderboardPagination
            currentPage={currentPage}
            totalPages={totalPages}
            goToPage={goToPage}
          />
        )}

      </div>
    </div>

    <LoginModal
      isOpen={showLoginModal}
      onClose={() => setShowLoginModal(false)}
    />
    </>
  );
}

export default memo(LeaderboardScreen);
