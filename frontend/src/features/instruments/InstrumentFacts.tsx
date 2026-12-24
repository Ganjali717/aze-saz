import type { Instrument } from '../../api/types';
import { useI18n } from '../../i18n/context';

/** «Saz haqqında»: what is known of an instrument, as tiles in one row. */
export function InstrumentFacts({ of: ins }: { of: Instrument }) {
  const { t } = useI18n();
  const facts = ([
    [t('instruments.tradition'), ins.tradition],
    [t('instruments.stringsTitle'), ins.strings],
    [t('instruments.fretsTitle'), ins.frets],
    [t('profile.altNames'), ins.altNames.join(', ')],
  ] as const).filter(([, v]) => v !== null && v !== '');
  if (facts.length === 0) return null;
  return (
    <section className="wrap about-thing" aria-labelledby="haqqinda">
      <div className="part-head">
        <h2 id="haqqinda">{t('instruments.about').replace('{name}', ins.name)}</h2>
      </div>
      <dl className="fact-tiles">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
