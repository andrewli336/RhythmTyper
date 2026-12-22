// View state saved on the stack entry so it can be restored
// It's written straight away, because by the time popstate fires, a snapshot taken on
// the way out would land on the wrong entry

import { useCallback, useState } from 'react';
import navigationStack from '../../core/navigation/navigationStack';
import type { Dispatch, SetStateAction } from 'react';

// View state that survives Back, under `key` on the entry's view object
export function useEntryState<T>(key: string, fallback: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    const stored = navigationStack.getView()?.[key] as T | undefined;
    return stored === undefined ? fallback : stored;
  });

  const set = useCallback((next: SetStateAction<T>) => {
    setValue(prev => {
      const resolved = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next;
      navigationStack.setView({ [key]: resolved });
      return resolved;
    });
  }, [key]);

  return [value, set];
}
