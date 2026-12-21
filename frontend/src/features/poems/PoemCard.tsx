import { Link } from 'react-router-dom';
import type { Poem } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';

// Tags: genre · topic · source status.
export function PoemCard({ poem, tone }: { poem: Poem; tone: ArtTone }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <Card
      to={paths.poem(poem.slug)}
      glyph="❦"
      tone={tone}
      tags={[taxonomy('poem_genre', poem.genre), poem.topic ?? t('poems.topicUnknown')]}
      status={poem.sourceStatus}
      isSample={poem.isSample}
      isDraft={poem.isDraft}
      title={poem.title}
      titleLevel="h4"
      text={
        <p>
          {poem.author ? (
            <Link className="inline-link" to={paths.ashiq(poem.author.slug)}>
              {poem.author.displayName}
            </Link>
          ) : (
            t('poems.authorUnknown')
          )}
          {poem.hava && (
            <>
              {' · '}
              {t('profile.sungTo')}:{' '}
              <Link className="inline-link" to={paths.hava(poem.hava.slug)}>
                {poem.hava.name}
              </Link>
            </>
          )}
        </p>
      }
      action={t('card.read')}
    />
  );
}
