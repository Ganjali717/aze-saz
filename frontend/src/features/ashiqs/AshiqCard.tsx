import type { AshiqCard as AshiqCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';

// Tags: period · place chain (village, rayon, mahal) · source status.
export function AshiqCard({ ashiq, tone }: { ashiq: AshiqCardData; tone: ArtTone }) {
  const { t } = useI18n();
  const { option, taxonomy } = useLabels();
  const place = ashiq.places.map((p) => p.name).join(', ') || t('meta.placeUnknown');
  return (
    <Card
      to={paths.ashiq(ashiq.slug)}
      glyph={ashiq.glyph}
      tone={tone}
      tags={[ashiq.period ?? t('meta.periodUnknown'), place]}
      status={ashiq.sourceStatus}
      isSample={ashiq.isSample}
      isDraft={ashiq.isDraft}
      title={ashiq.displayName}
      text={
        <p>
          {option('ashiqRoles', ashiq.role)}
          {ashiq.genres.length > 0 && ` · ${ashiq.genres.map((g) => taxonomy('poem_genre', g)).join(', ')}`}
        </p>
      }
      action={t('card.profile')}
    />
  );
}
