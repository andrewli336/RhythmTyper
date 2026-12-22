import { useState } from 'react';

// A change shown over a query's data until the query refetches
// `version` is the query's dataUpdatedAt, and the change is dropped when `scope` moves
// to a different map or list
interface Overlay<T> {
  version: number;
  scope: string | null;
  value: T;
}

type OverlayUpdate<T> = T | null | ((current: T | null) => T | null);
export type SetOverlay<T> = (value: OverlayUpdate<T>) => void;

export const useOverlay = <T>(version: number, scope: string | null = null): [T | null, SetOverlay<T>] => {
  const [overlay, setOverlay] = useState<Overlay<T> | null>(null);
  const live = (o: Overlay<T> | null) => (o && o.version === version && o.scope === scope ? o.value : null);
  const set = (value: OverlayUpdate<T>) => setOverlay(prev => {
    const next = typeof value === 'function' ? (value as (current: T | null) => T | null)(live(prev)) : value;
    return next === null ? null : { version, scope, value: next };
  });
  return [live(overlay), set];
};
