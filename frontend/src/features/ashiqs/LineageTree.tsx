import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Lineage } from '../../api/types';
import { Icon } from '../../components/ui/Icon';
import { Maximize, ZoomIn, ZoomOut } from '../../components/ui/icons';
import { FEATURED_ASHIQ } from '../../config/lineage';
import { useI18n } from '../../i18n/context';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { kinOf, middleOf, whole } from './lineage';
import { LineageCard, LineageMap, LineageRows } from './LineageView';

const COL = 280; // px of a generation at 100 %
const STEPS = [0.5, 0.65, 0.8, 1, 1.25, 1.5];
const plain = (s: string) => s.toLocaleLowerCase('az').replace(/ə/g, 'e').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

/** Everybody with a teacher or a pupil. The field scrolls, is dragged with
 * the mouse and is made larger; the search brings one ashiq to the middle. */
export function LineageTree({ data }: { data: Lineage }) {
  const { t } = useI18n();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const kin = useMemo(() => kinOf(data), [data]);
  const laid = useMemo(() => whole(kin, t('lineage.modern')), [kin, t]);
  const [selected, setSelected] = useState(() => middleOf(kin, FEATURED_ASHIQ) ?? '');
  const [words, setWords] = useState('');
  const [step, setStep] = useState(3);
  const [show, setShow] = useState(0); // asks to bring the chosen one into view
  const pan = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(0);
  const held = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const moved = useRef(false); // a drag is not a click on whom it ends
  const zoom = STEPS[step] ?? 1;

  useEffect(() => {
    if (show === 0) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');
    const el = root.current?.querySelector<HTMLElement>(`[data-slug="${selected}"]`);
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: still ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  }, [show, selected]);

  // A scaled field keeps its old size for the scroll: the box around it tells the real one.
  useEffect(() => {
    const map = pan.current?.querySelector<HTMLElement>('.line-map');
    if (map) setSize(map.offsetHeight);
  }, [laid, narrow]);

  if (laid.nodes.length === 0) return <p className="muted">{t('lineage.empty')}</p>;
  const wanted = plain(words.trim());
  const found = wanted.length < 2 ? null : laid.nodes.filter((n) => plain(n.ashiq.displayName).includes(wanted)).slice(0, 8);
  const pick = (slug: string) => { setSelected(slug); setWords(''); setShow((n) => n + 1); };
  const card = kin.bySlug.get(selected);
  const props = { laid, kin, selected, onSelect: setSelected, label: t('lineage.tree') };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return; // a finger scrolls by itself
    moved.current = false;
    held.current = { x: e.clientX, y: e.clientY, left: e.currentTarget.scrollLeft, top: e.currentTarget.scrollTop };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const h = held.current;
    if (!h) return;
    if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 4) { moved.current = true; e.currentTarget.classList.add('held'); }
    e.currentTarget.scrollTo(h.left + h.x - e.clientX, h.top + h.y - e.clientY);
  };
  const up = (e: PointerEvent<HTMLDivElement>) => { held.current = null; e.currentTarget.classList.remove('held'); };

  return (
    <div ref={root}>
      <div className="line-tools">
        <label>
          {t('lineage.search')}
          <input type="search" value={words} onChange={(e) => { setWords(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter' && found?.[0]) pick(found[0].ashiq.slug); }} />
        </label>
        {!narrow && (
          <>
            <button type="button" className="chip" aria-label={t('saz.farther')} title={t('saz.farther')} disabled={step === 0} onClick={() => { setStep(step - 1); }}><Icon of={ZoomOut} size={20} /></button>
            <button type="button" className="chip" aria-label={t('saz.nearer')} title={t('saz.nearer')} disabled={step === STEPS.length - 1} onClick={() => { setStep(step + 1); }}><Icon of={ZoomIn} size={20} /></button>
            <button type="button" className="chip" aria-label="100%" title="100%" onClick={() => { setStep(3); setShow((n) => n + 1); }}><Icon of={Maximize} size={20} /></button>
          </>
        )}
        <div role="status">
          {found?.length === 0 && t('lineage.none')}
          {found && found.length > 0 && <ul>{found.map((n) => <li key={n.ashiq.slug}><button type="button" className="chip" onClick={() => { pick(n.ashiq.slug); }}>{n.ashiq.displayName}</button></li>)}</ul>}
        </div>
      </div>
      {narrow ? (
        <LineageRows {...props} />
      ) : (
        <div className="line">
          <div className="line-pan" ref={pan} role="region" aria-label={t('lineage.map')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} onClickCapture={(e) => { if (moved.current) { moved.current = false; e.stopPropagation(); } }}>
            <div style={{ width: laid.cols.length * COL * zoom, height: size ? size * zoom : undefined }}>
              <div style={{ width: laid.cols.length * COL, transform: `scale(${String(zoom)})`, transformOrigin: '0 0' }}>
                <LineageMap {...props} />
              </div>
            </div>
          </div>
          {card && <LineageCard a={card} kin={kin} />}
        </div>
      )}
    </div>
  );
}
