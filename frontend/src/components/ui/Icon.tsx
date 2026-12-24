import type { ComponentType, SVGProps } from 'react';
import './icon.css';

type Shape = ComponentType<Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: string | number }>;

interface IconProps {
  /** From ./icons, the one list of them. */
  of: Shape;
  /** Pixels at the usual size of text; it grows with the text of the reader. */
  size?: 16 | 20 | 24;
  /** Said when the icon stands without words; else it is only a picture. */
  label?: string;
  /** Words stand before or after it: 8 px between them. */
  side?: 'before' | 'after';
  /** A filled shape: play, pause, a star that is on. */
  solid?: boolean;
  className?: string;
}

/** An icon: Lucide or a mark of the portal, in the colour of its text. */
export function Icon({ of: Of, size = 20, label, side, solid = false, className }: IconProps) {
  return (
    <Of
      className={['icon', side && `icon-${side}`, className].filter(Boolean).join(' ')}
      size={`${String(size / 16)}rem`}
      strokeWidth={size === 16 ? 2 : 1.75}
      fill={solid ? 'currentColor' : 'none'}
      focusable="false"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}
