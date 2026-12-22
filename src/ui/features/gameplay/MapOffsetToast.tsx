import { useEffect, useState } from 'react';
import { UI_FONT } from '../../../constants/fonts';
import { subscribeMapOffsets } from '../../../core/play/mapOffsets';
import { getActiveMapOffset } from '../../../core/play/onlineOffset';

const SHOWN_MS = 1500;

// Shows the map's offset for a moment after Shift - or Shift + changes it
export function MapOffsetToast() {
  const [offset, setOffset] = useState<number | null>(null);

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeMapOffsets(() => {
      clearTimeout(timeoutId);
      setOffset(getActiveMapOffset());
      timeoutId = setTimeout(() => setOffset(null), SHOWN_MS);
    });
    return () => {
      clearTimeout(timeoutId);
      unsubscribe();
    };
  }, []);

  if (offset === null) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: '112px',
        left: '50%',
        transform: 'translateX(-50%)',
        padding: '8px 16px',
        borderRadius: '8px',
        background: 'rgba(0, 0, 0, 0.7)',
        color: 'white',
        fontSize: '18px',
        fontFamily: UI_FONT,
        pointerEvents: 'none',
        zIndex: 1000,
      }}
    >
      Map offset: {offset > 0 ? '+' : ''}{offset}ms
    </div>
  );
}
