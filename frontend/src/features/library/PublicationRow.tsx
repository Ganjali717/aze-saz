import { Link } from 'react-router-dom';
import type { Publication } from '../../api/types';
import { paths } from '../../app/paths';
import { RightsBadge } from '../../components/ui/Badges';
import { CardMarks } from '../../components/ui/CardMarks';
import { Picture } from '../../components/ui/Picture';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { ReadLink } from './ReadLinks';
import { useLabels } from '../../lib/labels';

/** The cover: the real one, or a plain binding with the title on it. */
export function BookCover({ pub, tone }: { pub: Publication; tone: ArtTone }) {
  if (pub.image && pub.image.srcs.length > 0) return <Picture of={pub.image} sizes="96px" className="book" />;
  return (
    <span className={`book none art-${tone}`} aria-hidden="true">
      <i className="buta" />
      <b>{pub.title}</b>
      <small>{pub.authors[0]}</small>
    </span>
  );
}

// A row of the library (mockup S07).
export function PublicationRow({ pub, tone }: { pub: Publication; tone: ArtTone }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  return (
    <li className="book-row">
      <BookCover pub={pub} tone={tone} />
      <div>
        <p className="kind">{taxonomy('pub_type', pub.type)}</p>
        <Title>
          <Link className="card-link" to={paths.publication(pub.slug)}>
            {pub.title}
          </Link>
        </Title>
        <p>{[pub.authors.join(', '), pub.field, pub.year === null ? t('meta.yearUnknown') : String(pub.year)].filter(Boolean).join(' · ')}</p>
        <CardMarks of={pub} />
      </div>
      <div className="book-end">
        <RightsBadge rights={pub.rights} />
        <ReadLink of={pub} className="btn light" />
      </div>
    </li>
  );
}
