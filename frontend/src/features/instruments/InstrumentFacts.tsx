import type { Instrument } from '../../api/types';
import { useI18n } from '../../i18n/context';

export function InstrumentFacts({ of: ins }: { of: Instrument }) {
  const { t } = useI18n();
  const unknown = t('profile.yearsUnknown');
  return (
    <dl className="kv">
      <dt>{t('instruments.tradition')}</dt>
      <dd>{ins.tradition ?? unknown}</dd>
      <dt>{t('instruments.stringsTitle')}</dt>
      <dd>{ins.strings ?? unknown}</dd>
      <dt>{t('instruments.fretsTitle')}</dt>
      <dd>{ins.frets ?? unknown}</dd>
      <dt>{t('profile.altNames')}</dt>
      <dd>{ins.altNames.length ? ins.altNames.join(', ') : '—'}</dd>
    </dl>
  );
}
