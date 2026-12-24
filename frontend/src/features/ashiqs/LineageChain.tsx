import { useMemo, useState } from 'react';
import type { Lineage } from '../../api/types';
import { FEATURED_ASHIQ } from '../../config/lineage';
import { useI18n } from '../../i18n/context';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { around, kinOf, middleOf } from './lineage';
import { LineageCard, LineageMap, LineageRows } from './LineageView';

/** «Söz ustaddan şəyirdə belə keçib»: up to four generations around one
 * ashiq, chosen in the builder of the home page (EM 24.12). */
export function LineageChain({ data, ashiqId }: { data: Lineage; ashiqId?: string }) {
  const { t, tn } = useI18n();
  const narrow = useMediaQuery('(max-width: 1023px)');
  const kin = useMemo(() => kinOf(data), [data]);
  const middle = middleOf(kin, data.nodes.find((n) => n.id === ashiqId)?.slug, FEATURED_ASHIQ);
  const laid = useMemo(() => (middle ? around(kin, middle, t('lineage.modern'), narrow ? { rows: 4 } : {}) : null), [kin, middle, narrow, t]);
  const [chosen, setChosen] = useState<string | null>(null);
  if (!laid || !middle) return <p className="muted">{t('lineage.empty')}</p>;
  const selected = chosen ?? middle;
  const card = kin.bySlug.get(selected);
  const props = { laid, kin, selected, onSelect: setChosen, label: t('home.lineage.eyebrow') };
  return (
    <div className="line">
      {narrow ? <LineageRows {...props} /> : <LineageMap {...props} />}
      {laid.more > 0 && <p className="muted">{tn(laid.more, 'lineage.more')}</p>}
      {!narrow && card && <LineageCard a={card} kin={kin} />}
    </div>
  );
}
