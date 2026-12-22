import { useState, useEffect, useRef } from 'react';
import { audioManager } from '../../../core/managers/audioManager';
import { queryClient } from '../../../core/query/queryClient';
import { userSearchQuery, type UserSearchResult } from '../../../core/query/profile';
import { getCountryName } from '../../../lib/utils/locations';
import Flag from '../../shared/Flag';
import styles from './UserSearch.module.css';
import screenStyles from './LeaderboardScreen.module.css';
import type { ChangeEvent } from 'react';
import type { NavigateTo } from '../../../hooks/navigation/useNavigation';

interface UserSearchProps {
  onNavigate: NavigateTo;
}

export default function UserSearch({ onNavigate }: UserSearchProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<UserSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The newest text typed, so an answer for older text that lands late is dropped
  const latestQueryRef = useRef('');

  const handleSearchChange = (e: ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    latestQueryRef.current = query;

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (query.length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      setSearchLoading(false);
      return;
    }

    setSearchLoading(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await queryClient.fetchQuery(userSearchQuery(query, 10));
        if (latestQueryRef.current !== query) return;
        setSearchResults(results);
        setShowSearchResults(true);
        setSearchLoading(false);
      } catch (error) {
        console.error(error);
        if (latestQueryRef.current !== query) return;
        setSearchResults([]);
        setSearchLoading(false);
      }
    }, 300);
  };

  const handleSearchResultClick = (userId: string) => {
    audioManager.playButtonsound();
    setSearchQuery('');
    latestQueryRef.current = '';
    setSearchResults([]);
    setShowSearchResults(false);
    onNavigate('profile', { userId });
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setShowSearchResults(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
    };
  }, []);

  return (
    <div className={screenStyles.filterGroup} ref={searchRef}>
      <label className={screenStyles.filterLabel}>Search User</label>
      <div className={styles.searchContainer}>
        <input
          type="text"
          className={styles.searchInput}
          placeholder="Search by username"
          value={searchQuery}
          onChange={handleSearchChange}
          onFocus={() => searchResults.length > 0 && setShowSearchResults(true)}
        />
        {showSearchResults && (
          <div className={styles.searchResults}>
            {searchLoading ? (
              <div className={styles.searchResultItem}>
                <div className={styles.searchLoading}>Searching...</div>
              </div>
            ) : searchResults.length > 0 ? (
              searchResults.map((result) => (
                <div
                  key={result.userId}
                  className={styles.searchResultItem}
                  onClick={() => handleSearchResultClick(result.userId)}
                >
                  <div className={styles.searchResultUser}>
                    <Flag
                      countryCode={result.country}
                      size="small"
                      title={getCountryName(result.country)}
                    />
                    <span className={styles.searchResultUsername}>{result.username}</span>
                  </div>
                  <div className={styles.searchResultStats}>
                    <span className={styles.searchResultRank}>#{result.globalRank || '?'}</span>
                    <span className={styles.searchResultPP}>{Math.round(result.totalPP)}pp</span>
                  </div>
                </div>
              ))
            ) : (
              <div className={styles.searchResultItem}>
                <div className={styles.searchNoResults}>No users found</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
