import { useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { AshiqCard } from '../../api/types';
import { paths } from '../../app/paths';
import { StatusBadge } from '../../components/ui/Badges';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Info } from '../../components/ui/icons';
import { Picture } from '../../components/ui/Picture';
import { useI18n } from '../../i18n/context';
import { azOrdinal, branches, isProven, type Branch, type Edge, type Kin, type Laid, type Placed } from './lineage';
import './lineage.css';
import { useTerm } from '../../lib/terms';

export const ROW = 92; // px
const CARD = 80; // % of a column, the rest is for the strings
// One year alone says less than the period: «1801–» would look like a living man.
const years = (a: AshiqCard, term: (v: string | null) => string) => (a.birthYear && a.deathYear ? `${String(a.birthYear)}–${String(a.deathYear)}` : term(a.period) || a.birthYear);

function Face({ a }: { a: AshiqCard }) {
  if (a.image && a.image.srcs.length > 0) return <Picture of={a.image} sizes="48px" className="line-face" />;
  return <span className="line-face" aria-hidden="true">{a.glyph}</span>;
}

function Name({ a }: { a: AshiqCard }) {
  const term = useTerm();
  const more = [years(a, term), a.places[0]?.name].filter(Boolean).join(' · ');
  return (
    <>
      <Face a={a} />
      <span className="line-name">
        <b>{a.displayName}</b>
        {more && <small>{more}</small>}
      </span>
    </>
  );
}

/** `me` is the end of the links that is not named. */
function Kinship({ title, of, me, kin }: { title: string; of: Edge[] | undefined; me: string; kin: Kin }) {
  const { t } = useI18n();
  const Title = `h${String(useHeadingLevel() + 1)}` as 'h3' | 'h4';
  if (!of?.length) return null;
  return (
    <div>
      <Title className="line-kin">{title}</Title>
      <ul>
        {of.map((e) => {
          const a = kin.bySlug.get(e.from === me ? e.to : e.from);
          return a && (
            <li key={e.from + e.to}>
              <Link to={paths.ashiq(a.slug)}>{a.displayName}</Link>
              <details className="line-source">
                <summary aria-label={`${t('lineage.source')}: ${a.displayName}`}><Icon of={Info} size={20} /></summary>
                <p>
                  {e.source ? (e.source.url && /^https?:/.test(e.source.url) ? <a href={e.source.url} target="_blank" rel="noreferrer">{e.source.title}</a> : e.source.title) : t('lineage.noSource')}
                  {[e.source?.citation, e.page, e.years].filter(Boolean).map((x) => <small key={x}>{x}</small>)}
                  <StatusBadge status={e.status} />
                </p>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Who this is, their teachers and pupils, and what each link rests on.
 * Under a row of the list the name is already there: `named`. */
export function LineageCard({ a, kin, named = false }: { a: AshiqCard; kin: Kin; named?: boolean }) {
  const term = useTerm();
  const { t } = useI18n();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3';
  return (
    <section className="line-card" aria-label={a.displayName}>
      <header>
        <Title className={named ? 'sr-only' : undefined}>{a.displayName}</Title>
        {!named && <p>{[years(a, term), a.places[0]?.name].filter(Boolean).join(' · ')}</p>}
        <Link className="btn ghost" to={paths.ashiq(a.slug)}>{t('lineage.open')} <Icon of={ArrowRight} size={16} /></Link>
      </header>
      <Kinship title={t('lineage.teachers')} of={kin.teachers.get(a.slug)} me={a.slug} kin={kin} />
      <Kinship title={t('lineage.pupils')} of={kin.pupils.get(a.slug)} me={a.slug} kin={kin} />
      <Kinship title={t('lineage.family')} of={kin.family.get(a.slug)} me={a.slug} kin={kin} />
      <Kinship title={t('lineage.peers')} of={kin.peers.get(a.slug)} me={a.slug} kin={kin} />
    </section>
  );
}

const kinSet = (kin: Kin, slug: string) => new Set([slug, ...(kin.teachers.get(slug) ?? []).map((e) => e.from), ...(kin.pupils.get(slug) ?? []).map((e) => e.to)]);

interface Props {
  laid: Laid;
  kin: Kin;
  selected: string;
  onSelect: (slug: string) => void;
  label: string;
}

/** What the builder of the office adds to the map. */
interface Tools {
  onDown?: (e: PointerEvent, slug: string) => void;
  onLink?: (e: Edge) => void;
  /** A class for a link: new, changed, removed. */
  tone?: (e: Edge) => string;
  /** Whom the dragged one stands over. */
  target?: string | null;
  pinned?: (slug: string) => boolean;
}

/** Generations from left to right, joined by the strings of a saz. */
export function LineageMap({ laid, kin, selected, onSelect, label, onDown, onLink, tone, target, pinned }: Props & Tools) {
  const { t, lang } = useI18n();
  const [over, setOver] = useState<string | null>(null);
  const [at, setAt] = useState(selected); // where the keyboard stands
  const box = useRef<HTMLDivElement>(null);
  const cols = laid.cols;
  const bright = kinSet(kin, over ?? selected);
  const lit = (e: Edge) => e.from === (over ?? selected) || e.to === (over ?? selected);
  const pos = new Map(laid.nodes.map((n) => [n.ashiq.slug, n]));
  const stop = pos.has(at) ? at : pos.has(selected) ? selected : laid.nodes[0]?.ashiq.slug;
  const inCol = (c: number) => laid.nodes.filter((n) => n.col === c).sort((a, b) => a.row - b.row);

  const go = (n: Placed | undefined) => {
    if (!n) return;
    setAt(n.ashiq.slug);
    box.current?.querySelector<HTMLElement>(`[data-slug="${n.ashiq.slug}"]`)?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const me = stop ? pos.get(stop) : undefined;
    if (!me) return;
    const col = inCol(me.col);
    const next: Record<string, () => Placed | undefined> = {
      ArrowDown: () => col[col.indexOf(me) + 1],
      ArrowUp: () => col[col.indexOf(me) - 1],
      ArrowRight: () => pos.get(laid.links.find((l) => l.from === me.ashiq.slug)?.to ?? ''),
      ArrowLeft: () => pos.get(laid.links.find((l) => l.to === me.ashiq.slug)?.from ?? ''),
      Home: () => inCol(0)[0],
      End: () => inCol(cols - 1).at(-1),
    };
    if (next[e.key]) go(next[e.key]?.());
    else if (e.key === 'Enter' || e.key === ' ') onSelect(me.ashiq.slug);
    else return;
    e.preventDefault();
  };

  return (
    <div className="line-map" style={{ '--cols': cols } as CSSProperties}>
      <div className="line-axis" aria-hidden="true">{Array.from({ length: laid.cols }, (_, i) => <span key={i}>{t('lineage.generation').replace('{n}', lang === 'az' ? azOrdinal(i + 1) : String(i + 1))}</span>)}</div>
      <div className="line-field" ref={box} style={{ height: laid.rows * ROW }} role="tree" aria-label={label} onKeyDown={onKeyDown}>
        <svg viewBox={`0 0 ${String(cols * 100)} ${String(laid.rows * ROW)}`} preserveAspectRatio="none" aria-hidden="true">
          {laid.links.map((e) => {
            const [a, b] = [pos.get(e.from), pos.get(e.to)];
            if (!a || !b) return null;
            const [x1, y1, x2, y2] = [a.col * 100 + CARD, (a.row + 0.5) * ROW, b.col * 100, (b.row + 0.5) * ROW];
            const mid = Math.max(10, (x2 - x1) / 2);
            const d = `M${String(x1)} ${String(y1)}C${String(x1 + mid)} ${String(y1)} ${String(x2 - mid)} ${String(y2)} ${String(x2)} ${String(y2)}`;
            return (
              <g key={e.from + e.to}>
                <path className={`${isProven(e) ? '' : 'open'}${lit(e) ? ' lit' : ''} ${tone?.(e) ?? ''}`} strokeWidth={Math.max(1.25, 3.5 - a.col * 0.9)} d={d} />
                {onLink && <path className="line-grip" d={d} onClick={() => { onLink(e); }} />}
              </g>
            );
          })}
        </svg>
        {[...laid.nodes].sort((a, b) => a.col - b.col || a.row - b.row).map((n) => {
          const col = inCol(n.col);
          const s = n.ashiq.slug;
          return (
            <div
              key={s}
              data-slug={s}
              role="treeitem"
              aria-level={n.col + 1}
              aria-setsize={col.length}
              aria-posinset={col.indexOf(n) + 1}
              aria-selected={s === selected}
              tabIndex={s === stop ? 0 : -1}
              className={`line-node${s === selected ? ' main' : bright.has(s) ? ' kin' : ' dim'}${s === target ? ' target' : ''}${pinned?.(s) ? ' pinned' : ''}`}
              style={{ left: `${String((n.col * 100) / cols)}%`, width: `${String(CARD / cols)}%`, top: (n.row + 0.5) * ROW }}
              onClick={() => { setAt(s); onSelect(s); }}
              onPointerDown={onDown && ((e) => { onDown(e, s); })}
              onFocus={() => { setAt(s); }}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOver(s); }}
              onPointerLeave={() => { setOver(null); }}
            >
              <Name a={n.ashiq} />
            </div>
          );
        })}
      </div>
      {laid.links.some((e) => !isProven(e)) && <p className="line-legend"><i aria-hidden="true" />{t('lineage.unproven')}</p>}
    </div>
  );
}

/** The same on a narrow screen: a list with steps, the card under its row. */
export function LineageRows({ laid, kin, selected, onSelect, label }: Props) {
  const { t } = useI18n();
  const id = useId();
  const row = (b: Branch, depth: number): ReactNode => {
    const s = b.ashiq.slug;
    const open = s === selected;
    return (
      <li key={s} className={b.link && !isProven(b.link) ? 'open' : undefined} style={{ '--string': `${String(Math.max(1.5, 3.5 - depth))}px` } as CSSProperties}>
        <button type="button" data-slug={s} className={`line-node${open ? ' main' : ''}`} aria-expanded={open} aria-controls={open ? `${id}-${s}` : undefined} onClick={() => { onSelect(open ? '' : s); }}>
          <Name a={b.ashiq} />
        </button>
        {open && <div id={`${id}-${s}`}><LineageCard a={b.ashiq} kin={kin} named /></div>}
        {b.pupils.length > 0 && <ul>{b.pupils.map((p) => row(p, depth + 1))}</ul>}
      </li>
    );
  };
  return (
    <div className="line-rows">
      <ul aria-label={label}>{branches(laid).map((b) => row(b, 0))}</ul>
      {laid.links.some((e) => !isProven(e)) && <p className="line-legend"><i aria-hidden="true" />{t('lineage.unproven')}</p>}
    </div>
  );
}
