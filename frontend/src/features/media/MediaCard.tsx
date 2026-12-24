import { Link } from 'react-router-dom';
import type { MediaCard as MediaCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import { useLabels } from '../../lib/labels';
import { Icon } from '../../components/ui/Icon';
import { Play } from '../../components/ui/icons';

// A recording of mockup S09: a wide tile with the play mark and its kind,
// the title and who takes part under it. No picture from YouTube is asked
// for here: nothing goes to Google before the visitor presses play.
export function MediaCard({ media, tone }: { media: MediaCardData; tone: ArtTone }) {
  const { t } = useI18n();
  const { option, taxonomy } = useLabels();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  const img = media.files?.images?.reduce((a, x) => (x.width > a.width ? x : a));
  const duration = formatDuration(media.durationSec);
  return (
    <article className="clip">
      <div className={`clip-art art-${tone}`} aria-hidden="true">
        {img && <img src={img.url} alt="" loading="lazy" />}
        {media.kind !== 'image' && (
          <span className="play">
            <Icon of={Play} size={16} solid />
          </span>
        )}
      </div>
      <p className="clip-tags">
        <span>{[...new Set([taxonomy('media_type', media.type), option('mediaKinds', media.kind)])].filter(Boolean).join(' · ')}</span>
        {duration && <span>{duration}</span>}
      </p>
      <Title>
        <Link className="card-link" to={paths.mediaItem(media.slug)}>
          {media.title.trim() || t('card.untitled')}
        </Link>
      </Title>
      {media.ashiqs.length > 0 && (
        <p>
          {media.ashiqs.map((a, i) => (
            <span key={a.slug}>
              {i > 0 && ', '}
              <Link className="inline-link" to={paths.ashiq(a.slug)}>
                {a.displayName}
              </Link>
            </span>
          ))}
        </p>
      )}
      <CardMarks of={media} />
    </article>
  );
}
