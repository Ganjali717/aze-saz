import { useI18n } from '../../i18n/context';
import { Anatomy } from './Anatomy';
import { LAYOUTS, PICTURES, type Drawn } from './layouts';

/** «Balaban necə qurulub?», «Zurna necə qurulub?». */
export function InstrumentAnatomy({ slug }: { slug: Drawn }) {
  const { t } = useI18n();
  return (
    <Anatomy
      key={slug}
      slug={slug}
      eyebrow={t(`${slug}.eyebrow`)}
      title={t(`${slug}.title`)}
      text={t('instruments.anatomyText')}
      picture={<img {...PICTURES[slug]} alt={t(`${slug}.alt`)} loading="lazy" />}
      marks={LAYOUTS[slug].marks}
      load={(m) => m.loadDrawn(slug)}
      studio={(m, props) => <m.InstrumentStudio {...props} slug={slug} />}
      model
    />
  );
}
