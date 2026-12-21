import { Link } from 'react-router-dom';
import type { HavaCard as HavaCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import { useLabels } from '../../lib/labels';

// Tags: group · available materials (audio, notation …) · source status.
export function HavaCard({ hava, tone }: { hava: HavaCardData; tone: ArtTone }) {
  const { t } = useI18n();
  const { option } = useLabels();
  const features = hava.features.map((f) => option('havaFeatures', f)).join(', ') || t('meta.noMaterials');
  return (
    <Card
      to={paths.hava(hava.slug)}
      glyph="♪"
      tone={tone}
      tags={[hava.group || t('meta.groupUnknown'), features]}
      status={hava.sourceStatus}
      isSample={hava.isSample}
      isDraft={hava.isDraft}
      title={hava.name}
      text={
        hava.ashiqs.length > 0 && (
          <p>
            {t('hava.linked')}:{' '}
            {hava.ashiqs.map((a, i) => (
              <span key={a.slug}>
                {i > 0 && ', '}
                <Link className="inline-link" to={paths.ashiq(a.slug)}>
                  {a.displayName}
                </Link>
              </span>
            ))}
          </p>
        )
      }
      foot={<span className="muted small">{formatDuration(hava.durationSec) ?? t('meta.durationUnknown')}</span>}
      action={t('card.passport')}
    />
  );
}
