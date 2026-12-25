import { Link } from 'react-router-dom';
import type { AshiqCard as AshiqCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { Medallion } from '../../components/ui/Medallion';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import type { ArtTone } from '../../components/ui/tone';
import { useTerm } from '../../lib/terms';

// A person of mockup S01: the portrait (or the medallion), the name, and
// under it the period and the village.
export function AshiqCard({ ashiq, tone }: { ashiq: AshiqCardData; tone: ArtTone }) {
  const term = useTerm();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  const line = [term(ashiq.period), ashiq.places[0]?.name].filter(Boolean).join(' · ');
  return (
    <article className="person">
      <Medallion image={ashiq.image} letter={ashiq.glyph} tone={tone} sizes="(max-width: 560px) 50vw, 240px" />
      <Title>
        <Link className="card-link" to={paths.ashiq(ashiq.slug)}>
          {ashiq.displayName}
        </Link>
      </Title>
      {line && <p>{line}</p>}
      <CardMarks of={ashiq} />
    </article>
  );
}
