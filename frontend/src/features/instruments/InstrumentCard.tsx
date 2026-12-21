import type { Instrument } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';

// Tags: tradition · strings/frets · source status.
export function InstrumentCard({ instrument, tone }: { instrument: Instrument; tone: ArtTone }) {
  const { t } = useI18n();
  const build =
    instrument.strings === null && instrument.frets === null
      ? t('instruments.buildUnknown')
      : `${instrument.strings ?? '?'} ${t('instruments.strings')} · ${instrument.frets ?? '?'} ${t('instruments.frets')}`;
  return (
    <Card
      to={paths.instrument(instrument.slug)}
      glyph={instrument.name.charAt(0)}
      tone={tone}
      tags={[instrument.tradition ?? t('instruments.traditionUnknown'), build]}
      status={instrument.sourceStatus}
      isSample={instrument.isSample}
      isDraft={instrument.isDraft}
      title={instrument.name}
      text={instrument.altNames.length > 0 && <p>{instrument.altNames.join(', ')}</p>}
      action={t('card.view')}
    />
  );
}
