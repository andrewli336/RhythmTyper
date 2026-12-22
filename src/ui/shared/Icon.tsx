// A Heroicons (solid) icon, picked by meaning rather than file name
import type { SVGProps } from 'react';
import { ICONS, type IconName } from '../../lib/icons/iconMap';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name' | 'color'> {
  name: IconName;
  size?: number | string;
  color?: string;
  title?: string;
}

export function Icon({
  name, size = 20, color = 'currentColor', className, title, style, ...rest
}: IconProps) {
  // Untyped callers can still pass a name that doesn't exist
  const icon = ICONS[name] as (typeof ICONS)[IconName] | undefined;
  if (!icon) {
    if (import.meta.env?.DEV) console.warn(`<Icon>: unknown icon name "${name}"`);
    return null;
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={color}
      className={className}
      // flexShrink:0 keeps the icon at its size inside flex buttons that have padding
      style={{ flexShrink: 0, ...style }}
      aria-hidden={title ? undefined : true}
      aria-label={title || undefined}
      role={title ? 'img' : undefined}
      dangerouslySetInnerHTML={{ __html: icon.inner }}
      {...rest}
    />
  );
}
