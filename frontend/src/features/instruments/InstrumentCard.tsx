import sazUrl from '@assets/saz.webp';
import type { Instrument } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import { Music } from '../../components/ui/icons';
import { Picture } from '../../components/ui/Picture';
import { useI18n } from '../../i18n/context';
import { ThingCard } from './ThingCard';

/** An instrument to choose: its photo (the saz has a drawing of its own,
 * another one without a photo the sign of music), the name, one line, and
 * «3D» when there is a model. */
export function InstrumentCard({ instrument: ins }: { instrument: Instrument }) {
  const { t } = useI18n();
  const saz = ins.slug === 'saz';
  return (
    <ThingCard
      to={paths.instrument(ins.slug)}
      level={useHeadingLevel()}
      title={ins.name.trim() || t('card.untitled')}
      line={ins.summary ?? ins.altNames.join(', ')}
      model={saz}
      marks={<CardMarks of={ins} />}
      art={ins.image ? <Picture of={ins.image} sizes="(max-width: 767px) 100vw, 400px" /> : saz ? <img className="lying" src={sazUrl} alt="" width={271} height={1100} loading="lazy" /> : <Music aria-hidden="true" size={96} strokeWidth={1} />}
    />
  );
}
