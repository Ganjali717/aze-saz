import type { Picture as Pic } from '../../api/types';
import './picture.css';

const pct = (n: number) => `${String(n)}%`;

/** The main picture of an item inside a frame. The crop is made here and
 * not in the file; the focal point stays in view when the frame cuts. */
export function Picture({ of, sizes, className = '', eager = false }: { of: Pic; sizes: string; className?: string; eager?: boolean }) {
  const best = of.srcs.reduce<Pic['srcs'][number] | undefined>((a, x) => (!a || x.width > a.width ? x : a), undefined);
  if (!best) return null;
  const same = of.srcs.filter((x) => x.mime === best.mime);
  const { crop, focus } = of;
  // The cropped part fills the frame: the whole picture is that much larger.
  const box = crop ? { width: pct(10000 / crop.w), height: pct(10000 / crop.h), left: pct((-crop.x * 100) / crop.w), top: pct((-crop.y * 100) / crop.h) } : undefined;
  return (
    <span className={`picture ${className}`}>
      <img
        src={best.url}
        srcSet={same.map((x) => `${x.url} ${String(x.width)}w`).join(', ')}
        sizes={sizes}
        alt={of.alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        style={{ ...box, objectPosition: focus ? `${pct(focus.x)} ${pct(focus.y)}` : undefined }}
      />
    </span>
  );
}

/** Caption, author and licence under a picture. */
export function PictureCredit({ of }: { of: Pic }) {
  const credit = [of.author, of.license].filter(Boolean).join(' · ');
  if (!of.caption && !credit) return null;
  return (
    <figcaption className="picture-credit">
      {of.caption} {credit && (of.sourceUrl ? <a href={of.sourceUrl} target="_blank" rel="noopener noreferrer">{credit}</a> : <small>{credit}</small>)}
    </figcaption>
  );
}

/** The picture of a page with its caption, in the column of the text. */
export function PagePicture({ of }: { of?: Pic }) {
  if (!of) return null;
  return (
    <figure className="page-picture">
      <Picture of={of} sizes="(max-width: 860px) 100vw, 860px" className="wide" eager />
      <PictureCredit of={of} />
    </figure>
  );
}
