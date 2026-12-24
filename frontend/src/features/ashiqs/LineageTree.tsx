import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lineage } from '../../api/types';
import { Icon } from '../../components/ui/Icon';
import { Maximize, ZoomIn, ZoomOut } from '../../components/ui/icons';
import { FEATURED_ASHIQ } from '../../config/lineage';
import { useI18n } from '../../i18n/context';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { LineageField } from './LineageField';
import { kinOf, middleOf, STEPS, whole } from './lineage';
import { LineageCard, LineageMap, LineageRows } from './LineageView';

const plain = (s: string) => s.toLocaleLowerCase('az').replace(/ə/g, 'e').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

/** Everybody with a teacher or a pupil. The field scrolls, is dragged with
 * the mouse and is made larger; the search brings one ashiq to the middle. */
export function LineageTree({ data }: { data: Lineage }) {
  const { t } = useI18n();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const kin = useMemo(() => kinOf(data), [data]);
  const laid = useMemo(() => whole(kin, t('lineage.modern'), data.pins), [kin, data, t]);
  const [selected, setSelected] = useState(() => middleOf(kin, FEATURED_ASHIQ) ?? '');
  const [words, setWords] = useState('');
  const [step, setStep] = useState(3);
  const [show, setShow] = useState(0); // asks to bring the chosen one into view
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (show === 0) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');
    const el = root.current?.querySelector<HTMLElement>(`[data-slug="${selected}"]`);
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: still ? 'auto' : 'smooth' });
    el?.focus({ preventScroll: true });
  }, [show, selected]);

  if (laid.nodes.length === 0) return <p className="muted">{t('lineage.empty')}</p>;
  const wanted = plain(words.trim());
  const found = wanted.length < 2 ? null : laid.nodes.filter((n) => plain(n.ashiq.displayName).includes(wanted)).slice(0, 8);
  const pick = (slug: string) => { setSelected(slug); setWords(''); setShow((n) => n + 1); };
  const card = kin.bySlug.get(selected);
  const props = { laid, kin, selected, onSelect: setSelected, label: t('lineage.tree') };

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
          <LineageField cols={laid.cols.length} zoom={STEPS[step] ?? 1} label={t('lineage.map')}><LineageMap {...props} /></LineageField>
          {card && <LineageCard a={card} kin={kin} />}
        </div>
      )}
    </div>
  );
}
