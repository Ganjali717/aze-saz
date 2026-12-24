import { Link } from 'react-router-dom';
import type { Poem } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { firstLine } from './firstLine';

// A poem of mockup S05: the genre, the title, its first line, the author.
export function PoemCard({ poem, author = true }: { poem: Poem; author?: boolean }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  const line = firstLine(poem);
  return (
    <article className="text-card">
      <p className="kind">{taxonomy('poem_genre', poem.genre)}</p>
      <Title>
        <Link className="card-link" to={paths.poem(poem.slug)}>
          {poem.title.trim() || t('card.untitled')}
        </Link>
      </Title>
      {line && <p className="verse">{line}</p>}
      {author && (
        <p>
          {poem.author ? (
            <Link className="inline-link" to={paths.ashiq(poem.author.slug)}>
              {poem.author.displayName}
            </Link>
          ) : (
            t('poems.authorUnknown')
          )}
        </p>
      )}
      <CardMarks of={poem} />
    </article>
  );
}
