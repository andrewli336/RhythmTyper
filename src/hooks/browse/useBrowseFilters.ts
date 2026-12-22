import { useState, useEffect } from 'react';
import type { SessionUser } from '../../core/services/auth';

// The browse filter toggles, read from localStorage only in the state initializers so the
// first render's cache key matches the first load's
export function useBrowseFilters(user: Pick<SessionUser, 'uid'> | null | undefined) {
  const [statusFilter, setStatusFilter] = useState(() => {
    return localStorage.getItem('browseStatusFilter') || 'leaderboard';
  });
  const [keysFilter, setKeysFilter] = useState(() => {
    return localStorage.getItem('browseKeysFilter') || 'all';
  });
  const [showExplicit, setShowExplicit] = useState(() => {
    const saved = localStorage.getItem('browseShowExplicit');
    return saved !== null ? saved === 'true' : true;
  });
  const [languageFilter, setLanguageFilter] = useState(() => {
    return localStorage.getItem('browseLanguageFilter') || 'all';
  });
  const [sortBy, setSortBy] = useState(() => {
    return localStorage.getItem('browseSortBy') || 'relevance';
  });
  const [favoritesOnly, setFavoritesOnly] = useState(() => {
    const saved = localStorage.getItem('browseFavoritesOnly');
    return saved !== null ? saved === 'true' : false;
  });
  const [unplayedOnly, setUnplayedOnly] = useState(() =>
    localStorage.getItem('browseUnplayedOnly') === 'true');
  // Maps near the player's level (2 stars for a guest), with the range set by the first page
  const [recommendedOnly, setRecommendedOnly] = useState(() =>
    localStorage.getItem('browseRecommended') !== 'false');

  useEffect(() => {
    localStorage.setItem('browseStatusFilter', statusFilter);
    localStorage.setItem('browseKeysFilter', keysFilter);
    localStorage.setItem('browseShowExplicit', showExplicit.toString());
    localStorage.setItem('browseLanguageFilter', languageFilter);
    localStorage.setItem('browseSortBy', sortBy);
    localStorage.setItem('browseFavoritesOnly', favoritesOnly.toString());
    localStorage.setItem('browseUnplayedOnly', unplayedOnly.toString());
    localStorage.setItem('browseRecommended', recommendedOnly.toString());
  }, [statusFilter, keysFilter, showExplicit, languageFilter, sortBy, favoritesOnly, unplayedOnly, recommendedOnly]);

  useEffect(() => {
    if (!user && favoritesOnly) {
      setFavoritesOnly(false);
    }
  }, [user, favoritesOnly]);

  return {
    statusFilter, setStatusFilter,
    keysFilter, setKeysFilter,
    showExplicit, setShowExplicit,
    languageFilter, setLanguageFilter,
    sortBy, setSortBy,
    favoritesOnly, setFavoritesOnly,
    unplayedOnly, setUnplayedOnly,
    recommendedOnly, setRecommendedOnly,
    favoritesOf: favoritesOnly && user ? user.uid : '',
    unplayedBy: unplayedOnly && user ? user.uid : '',
    recommendedFor: recommendedOnly ? (user?.uid || 'guest') : '',
  };
}
