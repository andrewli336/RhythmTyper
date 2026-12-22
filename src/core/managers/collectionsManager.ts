// Map collections, stored in localStorage

const STORAGE_KEY = 'rhythmTyper_collections';

export interface Collection {
  id: string;
  name: string;
  mapsetIds: string[];
}

// A collection as it's stored, where older saves have beatmapIds instead
type StoredCollection = Omit<Collection, 'mapsetIds'> & { mapsetIds?: string[]; beatmapIds?: string[] };

type CollectionsListener = (collections: Collection[]) => void;

class CollectionsManager {
  _collections: Collection[];
  _changeCallbacks: CollectionsListener[];

  constructor() {
    this._collections = this._load();
    this._changeCallbacks = [];
  }

  _load(): Collection[] {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data
        ? (JSON.parse(data) as StoredCollection[]).map(({ beatmapIds, ...c }) => ({ ...c, mapsetIds: c.mapsetIds ?? beatmapIds ?? [] }))
        : [];
    } catch {
      return [];
    }
  }

  _save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this._collections));
    this._notifyChange();
  }

  _notifyChange() {
    for (const cb of this._changeCallbacks) {
      cb(this._collections);
    }
  }

  _generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  subscribe(callback: CollectionsListener): () => void {
    this._changeCallbacks.push(callback);
    return () => {
      this._changeCallbacks = this._changeCallbacks.filter(cb => cb !== callback);
    };
  }

  getCollections(): Collection[] {
    return this._collections;
  }

  createCollection(name: string): Collection {
    const collection: Collection = {
      id: this._generateId(),
      name: name.trim(),
      mapsetIds: []
    };
    this._collections.push(collection);
    this._save();
    return collection;
  }

  deleteCollection(id: string) {
    this._collections = this._collections.filter(c => c.id !== id);
    this._save();
  }

  renameCollection(id: string, newName: string) {
    const collection = this._collections.find(c => c.id === id);
    if (collection) {
      collection.name = newName.trim();
      this._save();
    }
  }

  addMap(collectionId: string, mapsetId: string) {
    const collection = this._collections.find(c => c.id === collectionId);
    if (collection && !collection.mapsetIds.includes(mapsetId)) {
      collection.mapsetIds.push(mapsetId);
      this._save();
    }
  }

  removeMap(collectionId: string, mapsetId: string) {
    const collection = this._collections.find(c => c.id === collectionId);
    if (collection) {
      collection.mapsetIds = collection.mapsetIds.filter(id => id !== mapsetId);
      this._save();
    }
  }

  hasMap(collectionId: string, mapsetId: string): boolean {
    const collection = this._collections.find(c => c.id === collectionId);
    return collection ? collection.mapsetIds.includes(mapsetId) : false;
  }
}

const collectionsManager = new CollectionsManager();
export default collectionsManager;
