import { SYSTEM_FONT } from '../../../constants/fonts';
import { sortMods, getModColor, modLabel } from "../../../core/systems/mods/modUtils";
import type { CSSProperties } from 'react';
import type { RecordedModSettings } from '../../../core/systems/gameplay/gameplayConfig';

interface ModBadgesProps {
  mods: string[] | null | undefined;
  modSettings?: RecordedModSettings | null;
  style?: CSSProperties;
  className?: string;
}

// The inline absolute position is the desktop default, so a `className` override needs !important
export const ModBadges = ({ mods, modSettings = null, style = {}, className }: ModBadgesProps) => {
  const modNames = sortMods(mods);
  if (modNames.length === 0) return null;

  return (
    <div className={className} style={{
      display: 'inline-flex',
      gap: '2px',
      alignItems: 'center',
      position: 'absolute',
      right: '140px',
      top: '50%',
      transform: 'translateY(-50%)',
      ...style
    }}>
      {modNames.map((mod, index) => {
        const colors = getModColor(mod);
        return (
          <div
            key={index}
            style={{
              padding: '2px 6px',
              backgroundColor: colors.bg,
              border: `1px solid ${colors.border}`,
              borderRadius: '3px',
              fontSize: '12px',
              fontWeight: 'bold',
              color: colors.text,
              fontFamily: SYSTEM_FONT,
              lineHeight: '16px',
            }}
          >
            {modLabel(mod, modSettings)}
          </div>
        );
      })}
    </div>
  );
};
