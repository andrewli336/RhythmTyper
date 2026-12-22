import { useState, type CSSProperties, type MouseEventHandler } from 'react';
import { getAvatarColor } from '../../core/rendering/avatarGenerator';

// Falls back to the player's initial on a colour picked from their name
// The caller's classes set its size
interface AvatarProps {
  src: string | null | undefined;
  name: string | null | undefined;
  colorSeed?: string | null;
  imgClassName?: string;
  fallbackClassName?: string;
  style?: CSSProperties;
  fallbackStyle?: CSSProperties;
  alt?: string;
  onClick?: MouseEventHandler<HTMLElement>;
}

function Avatar({
  src,
  name,
  colorSeed = name,
  imgClassName,
  fallbackClassName,
  style,
  fallbackStyle,
  alt = '',
  onClick
}: AvatarProps) {
  // We remember which URL failed, not just that one did, so a new src still gets tried
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt={alt}
        className={imgClassName}
        style={style}
        onClick={onClick}
        onError={() => setFailedSrc(src)}
      />
    );
  }

  return (
    <div
      className={fallbackClassName}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
        ...fallbackStyle,
        background: getAvatarColor(colorSeed)
      }}
      onClick={onClick}
    >
      {(name || '?')[0]!.toUpperCase()}
    </div>
  );
}

export default Avatar;
