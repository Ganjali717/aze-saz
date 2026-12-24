import type { SVGProps } from 'react';

type Props = Omit<SVGProps<SVGSVGElement>, 'ref'> & { size?: string | number };

/** The drop of the portal's ornament, on the grid of the icons. */
export function Buta({ size = 24, strokeWidth, ...p }: Props) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinejoin="round" {...p}>
      <path d="M12 3c4 4.5 6.5 7.7 6.5 11.2A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.8C5.5 10.7 8 7.5 12 3z" />
    </svg>
  );
}

/** A saz: the bowl, the neck and the pegs. */
export function SazMark({ size = 24, strokeWidth, ...p }: Props) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...p}>
      <path d="M12 11.5c-2.6 1.6-4.3 3.7-4.3 5.9A4.2 4.2 0 0 0 12 21.5a4.2 4.2 0 0 0 4.3-4.1c0-2.2-1.7-4.3-4.3-5.9z" />
      <path d="M12 11.5V2.5M10 4h4M10 6.5h4M10.5 18.5h3" />
    </svg>
  );
}
