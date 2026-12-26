import sazUrl from '@assets/saz.webp';
import type { Instrument } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import { Music } from '../../components/ui/icons';
import { Picture } from '../../components/ui/Picture';
import { useI18n } from '../../i18n/context';
import { PICTURES } from './layouts';
import { hasModel } from './models';
import { ThingCard } from './ThingCard';

/** The instruments drawn for the site; the long ones lie across the card. */
const DRAWN: Record<string, { src: string; width: number; height: number } | undefined> = {
  saz: { src: sazUrl, width: 271, height: 1100 },
  ...PICTURES,
};

/** An instrument to choose: its photo (those with a
 * model have drawings of their own, another one the sign of music), the name, one line, and
 * «3D» when there is a model. */
export function InstrumentCard({ instrument: ins }: { instrument: Instrument }) {
  const { t } = useI18n();
  const drawn = DRAWN[ins.slug];
  return (
    <ThingCard
      to={paths.instrument(ins.slug)}
      level={useHeadingLevel()}
      title={ins.name.trim() || t('card.untitled')}
      line={ins.summary ?? ins.altNames.join(', ')}
      model={hasModel(ins.slug)}
      marks={<CardMarks of={ins} />}
      art={ins.image ? <Picture of={ins.image} sizes="(max-width: 767px) 100vw, 400px" /> : drawn ? <img className={drawn.width * 3 < drawn.height ? 'lying' : 'tall'} {...drawn} alt="" loading="lazy" /> : <Music aria-hidden="true" size={96} strokeWidth={1} />}
    />
  );
}
