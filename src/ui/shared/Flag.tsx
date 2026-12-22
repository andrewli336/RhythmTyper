import { useState, type CSSProperties } from 'react';
import 'iso3166-flags/css/iso3166-1-icons.css';
// iso3166-2-icons.css isn't imported, because the npm package doesn't have the regional SVGs
// Those load from the CDN instead

// Country flags come from the package's CSS
// Regional flags come from jsDelivr, with the country flag as a fallback
type FlagSize = 'small' | 'medium' | 'large';

interface FlagProps {
  countryCode?: string | null;
  regionCode?: string | null;
  // Either a named size or a CSS width
  size?: FlagSize | (string & {});
  className?: string;
  title?: string;
}

const Flag = ({ countryCode, regionCode, size = 'medium', className = '', title = '' }: FlagProps) => {
  const [imgError, setImgError] = useState(false);

  if ((!countryCode && !regionCode) || countryCode === 'XX' || countryCode === '??') {
    return null;
  }

  if (regionCode && regionCode.includes('-') && !imgError) {
    const country = regionCode.split('-')[0]!.toUpperCase();
    const cdnUrl = `https://cdn.jsdelivr.net/gh/amckenna41/iso3166-flags@main/iso3166-2-flags/${country}/${regionCode.toUpperCase()}.svg`;

    return (
      <img
        src={cdnUrl}
        alt={title || regionCode}
        title={title}
        className={className}
        style={{
          ...getSizeStyle(size),
          objectFit: 'contain',
          display: 'inline-block',
          verticalAlign: 'middle'
        }}
        onError={() => setImgError(true)}
      />
    );
  }

  const code = countryCode || (regionCode ? regionCode.split('-')[0] : null);
  if (!code) return null;

  return (
    <span
      className={`fi fi-${code.toLowerCase()} ${className}`}
      style={getSizeStyle(size)}
      title={title}
    />
  );
};

const getSizeStyle = (size: string): CSSProperties => {
  const sizeMap: Record<string, CSSProperties> = {
    small: { width: '16px', height: '12px' },
    medium: { width: '24px', height: '18px' },
    large: { width: '32px', height: '24px' }
  };

  return sizeMap[size] || { width: size, height: 'auto' };
};

export default Flag;
