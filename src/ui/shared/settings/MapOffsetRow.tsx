import { useSyncExternalStore } from 'react';
import common from './SettingsCommon.module.css';
import { OffsetSlider } from './SettingControls';
import type { Limits } from '../../../constants/settingLimits';
import { getMapOffset, setMapOffset, subscribeMapOffsets } from '../../../core/play/mapOffsets';

interface MapOffsetRowProps {
  // The map selected in song select, or null if there isn't one
  mapsetId: string | null;
  limits: Limits;
}

const MapOffsetRow = ({ mapsetId, limits }: MapOffsetRowProps) => {
  const value = useSyncExternalStore(subscribeMapOffsets, () => getMapOffset(mapsetId));
  if (!mapsetId) {
    return (
      <div className={common.settingItem}>
        <label className={common.settingLabel}>Map offset</label>
        <label className={common.settingLabelSmall}>Select a map in song select</label>
      </div>
    );
  }
  return (
    <OffsetSlider
      label="Map offset"
      title="Your own offset for the selected map, added to your audio offset and its online offset"
      hint="Shift - and Shift + change it while you play"
      value={value} onChange={(ms) => setMapOffset(mapsetId, ms)}
      limits={limits}
    />
  );
};

export default MapOffsetRow;
