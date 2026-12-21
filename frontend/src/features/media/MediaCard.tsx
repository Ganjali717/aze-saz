import { Link } from 'react-router-dom';
import type { MediaCard as MediaCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { RightsBadge } from '../../components/ui/Badges';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import { useLabels } from '../../lib/labels';

// Tags: archive type · audio/video · source status.
export function MediaCard({ media, tone }: { media: MediaCardData; tone: ArtTone }) {
  const { t } = useI18n();
  const { option, taxonomy } = useLabels();
  const duration = formatDuration(media.durationSec);
  return (
    <Card
      to={paths.mediaItem(media.slug)}
      glyph={media.kind === 'audio' ? '♪' : '▶'}
      tone={tone}
      tags={[taxonomy('media_type', media.type), option('mediaKinds', media.kind)]}
      status={media.sourceStatus}
      isSample={media.isSample}
      isDraft={media.isDraft}
      title={media.title}
      titleLevel="h4"
      artExtra={duration && <span className="dur">{duration}</span>}
      text={
        media.ashiqs.length > 0 && (
          <p>
            {t('media.participants')}:{' '}
            {media.ashiqs.map((a, i) => (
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
      foot={<RightsBadge rights={media.rights} />}
      action={t('card.open')}
    />
  );
}
