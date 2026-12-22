import { useEffect, useState } from 'react';
import collectionsManager from '../../core/managers/collectionsManager';
import type { Collection } from '../../core/managers/collectionsManager';

// The dropdown's collections, deselecting a deleted one
export const useCollections = (
  selectedCollection: string | null, setSelectedCollection: (id: string | null) => void
): Collection[] => {
  const [collections, setCollections] = useState(collectionsManager.getCollections());
  useEffect(() => collectionsManager.subscribe((updated) => setCollections([...updated])), []);

  useEffect(() => {
    if (selectedCollection && !collections.find(c => c.id === selectedCollection)) {
      setSelectedCollection(null);
    }
  }, [collections, selectedCollection, setSelectedCollection]);
  return collections;
};
