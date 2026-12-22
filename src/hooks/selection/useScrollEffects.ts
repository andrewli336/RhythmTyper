// Every scroll side effect on song select
// They all go through calculateScrollForIndex and animateScrollTo, so there's one definition
// of where a card sits and how the list gets there

import { useEffect, useLayoutEffect, useMemo } from 'react';
import { getCardHeight, getDifficultyHeight } from "../../ui/uiScaling";
import { listTotalHeight } from '../../ui/features/selection/layout';
import { getMapId } from '../../ui/features/selection/selectionHelpers';
import navigationStack from '../../core/navigation/navigationStack';
import { animateScrollTo, centredListScroll, scrollBounds } from '../../ui/features/selection/scrollAnimation';
import type { MutableRefObject } from 'react';
import type { SelectionScope } from './selectionScope';

// Re-centres the selected map when its list is rebuilt (sort, collection, search)
const useRecenterOnChange = <T>(value: T, previousRef: MutableRefObject<T>, {
  active, targetIndex, calculateScrollForIndex, scrollOffset, setScrollOffset,
  onFilteredOut
}: {
  active: boolean;
  targetIndex: number;
  calculateScrollForIndex: (targetIndex: number) => number;
  scrollOffset: number;
  setScrollOffset: (value: number) => void;
  onFilteredOut?: () => void;
}): void => {
  useEffect(() => {
    if (previousRef.current !== value && active) {
      if (targetIndex !== -1) {
        animateScrollTo(scrollOffset, calculateScrollForIndex(targetIndex), setScrollOffset);
      } else {
        onFilteredOut?.();
      }
    }
    previousRef.current = value;
  // scrollOffset is read, not tracked, or this would re-run on every frame of its own animation
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, active, targetIndex, calculateScrollForIndex, setScrollOffset]);
};

export const useScrollEffects = ({
  // Refs
  scrollToMapRef,
  init,

  // State
  maps,
  filteredMaps,
  canvas,
  selectedMapId,
  selectedDifficulty,
  navigationData,
  uploadedMapId,
  sortBy,
  previousSortRef,
  searchQuery,
  previousSearchRef,
  selectedCollection,
  previousCollectionRef,
  shouldRecenterScroll,
  scrollOffset,
  isAnimating,

  // Setters
  setScrollOffset,
  setUploadedMapId,
  setShouldRecenterScroll,
  setIsAnimating,
  setSearchQuery,
  setSelectedCollection,

  // Functions
  scrollToMap,
  calculateScrollForIndex,
  getListYPosition,
  selectAndPlayMap
}: SelectionScope): void => {
  // Where the selected map sits in the list as it's currently filtered
  const selectedFilteredIndex = useMemo(
    () => (selectedMapId ? filteredMaps.findIndex(b => getMapId(b) === selectedMapId) : -1),
    [filteredMaps, selectedMapId]
  );

  const totalHeight = () => listTotalHeight({
    filteredMaps,
    selectedMapId,
    cardHeight: getCardHeight(),
    difficultyHeight: getDifficultyHeight()
  });

  // Update the ref when scrollToMap changes (selectAndPlayMap uses it)
  useEffect(() => {
    scrollToMapRef.current = scrollToMap;
  }, [scrollToMap, scrollToMapRef]);

  // Re-centre the scroll after the UI scale changes
  useEffect(() => {
    if (!shouldRecenterScroll || !selectedMapId) return undefined;
    const frame = requestAnimationFrame(() => {
      scrollToMap(selectedMapId, selectedDifficulty);
      setShouldRecenterScroll(false);
    });
    return () => cancelAnimationFrame(frame);
  // Keyed on the recenter request and its target, since scrollToMap is rebuilt every render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldRecenterScroll, selectedMapId, selectedDifficulty]);

  // Set the initial scroll position so the selected map shows on mount
  useLayoutEffect(() => {
    // Skip a restored offset, and wait for the initial selection or we'd centre whatever is first
    if (!init.needsInitialScroll || !init.selectionApplied) return;
    if (!canvas || selectedFilteredIndex === -1) return;

    // No animation on the way in, the card is just already there
    setScrollOffset(calculateScrollForIndex(selectedFilteredIndex));
    init.markScrollSet();
  // Waits on the selection's index, and init's flags are read, not reacted to
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFilteredIndex, canvas, calculateScrollForIndex]);

  // A download can add the map a navigation was looking for, so let it try again
  useEffect(() => {
    init.resetBrowseNav();
  }, [maps.length, init]);

  // Handle navigation from the browse screen
  useEffect(() => {
    const navId = navigationData?.selectedMapId;
    const fromBrowse = navigationData?.fromScreen === 'browse' || navigationData?.fromScreen === 'mapInfo';

    if (!fromBrowse || !navId) return;
    // Wait for the whole library, since a search can leave the filtered list empty
    if (maps.length === 0) return;

    // The map is hidden by the search or collection, so clear the search first, then the collection
    // This runs again on the new list before it claims the navigation
    const inLibrary = maps.some(b => getMapId(b) === navId);
    if (inLibrary && !filteredMaps.some(b => getMapId(b) === navId)) {
      // Update the previous refs first, so re-centring after the search or collection change
      // doesn't animate back to the old selection over this navigation's scroll
      if (searchQuery) {
        previousSearchRef.current = '';
        setSearchQuery('');
        return;
      }
      if (selectedCollection) {
        previousCollectionRef.current = null;
        setSelectedCollection(null);
        return;
      }
    }

    // Claimed even on a miss, since loadAllMaps won't load anything new and retrying would loop
    if (!init.claimBrowseNav(navId)) return;

    const targetIndex = filteredMaps.findIndex(b => getMapId(b) === navId);
    if (targetIndex === -1) return;

    // Always set straight away for browse navigation, so nothing flashes
    setScrollOffset(calculateScrollForIndex(targetIndex));

    const target = maps.find(b => getMapId(b) === navId);
    if (target) {
      // forceReplay: false, so it doesn't restart if it's already playing
      selectAndPlayMap(target, { forceReplay: false });
      // Claim the selection, so the menuMap effect can't override it
      init.markSelectionApplied('browse');
      // Only once, because the payload lives on the stack entry, which outlives this screen
      // Otherwise every remount would reselect the map from Browse
      // A miss keeps the payload, so a download can still try again
      navigationStack.replaceParams({ fromScreen: null, selectedMapId: null });
    }
  // Keyed on the navigation and its list, since the helpers are rebuilt every render and
  // claimBrowseNav makes it run once
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigationData, filteredMaps, maps, searchQuery, selectedCollection]);

  // Handle scrolling to an uploaded map
  useEffect(() => {
    if (!uploadedMapId || filteredMaps.length === 0) return;

    // Skip if browse navigation is handling this map, or the audio plays twice
    if ((navigationData?.fromScreen === 'browse' || navigationData?.fromScreen === 'mapInfo') &&
        navigationData?.selectedMapId === uploadedMapId) {
      setUploadedMapId(null);
      return;
    }

    const targetIndex = filteredMaps.findIndex(b => getMapId(b) === uploadedMapId);
    if (targetIndex === -1) return;

    setScrollOffset(calculateScrollForIndex(targetIndex));

    const uploaded = maps.find(b => getMapId(b) === uploadedMapId);
    if (uploaded) selectAndPlayMap(uploaded);

    // Clear the uploaded ID so we don't scroll again
    setUploadedMapId(null);
  // Keyed on the upload and its list, since the helpers are rebuilt every render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadedMapId, filteredMaps, maps]);

  // The list gets rebuilt by sorting, filtering by collection, and searching
  const recenter = {
    active: !!selectedMapId && filteredMaps.length > 0,
    targetIndex: selectedFilteredIndex,
    calculateScrollForIndex,
    scrollOffset,
    setScrollOffset
  };

  useRecenterOnChange(sortBy, previousSortRef, recenter);
  useRecenterOnChange(selectedCollection, previousCollectionRef, recenter);
  useRecenterOnChange(searchQuery, previousSearchRef, {
    ...recenter,
    active: !!canvas && !!selectedMapId && filteredMaps.length > 0,
    // Search can hide the selected map, so centre the results rather than leave them at the top
    onFilteredOut: () => animateScrollTo(scrollOffset, centredListScroll(totalHeight(), getListYPosition()), setScrollOffset)
  });

  // Notice when scrolling stops and start the spring-back
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (init.shouldSkipSpringBack()) return;

      const { minScroll, maxScroll } = scrollBounds(totalHeight(), getListYPosition());
      if (scrollOffset < minScroll || scrollOffset > maxScroll) setIsAnimating(true);
    }, 150);

    return () => clearTimeout(timeoutId);
  // totalHeight gets rebuilt every render, but its inputs (the list, the canvas) are listed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollOffset, filteredMaps, canvas, getListYPosition, init, setIsAnimating]);

  // A spring, not the shared ease-out, since it starts mid-overscroll with no fixed duration
  useEffect(() => {
    if (!isAnimating) return;

    let animationFrameId: number;

    const animate = () => {
      const { minScroll, maxScroll } = scrollBounds(totalHeight(), getListYPosition());
      const targetScroll = Math.max(minScroll, Math.min(maxScroll, scrollOffset));
      const distance = targetScroll - scrollOffset;

      if (Math.abs(distance) > 0.5) {
        setScrollOffset(scrollOffset + distance * 0.1);
        animationFrameId = requestAnimationFrame(animate);
      } else {
        setScrollOffset(targetScroll);
        setIsAnimating(false);
      }
    };

    animationFrameId = requestAnimationFrame(animate);

    return () => cancelAnimationFrame(animationFrameId);
  // totalHeight gets rebuilt every render, but its inputs (the list, the canvas) are listed
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAnimating, scrollOffset, filteredMaps, canvas, getListYPosition, setScrollOffset, setIsAnimating]);
};
