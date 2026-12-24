import { Link } from 'react-router-dom';
import type { AshiqRef } from '../../api/types';
import { paths } from '../../app/paths';
import { CardGrid } from './CardGrid';
import { CardMarks } from './CardMarks';
import { Medallion } from './Medallion';
import { toneAt } from './tone';

/** Ashiqs a record names, as medallions. The reference has no portrait. */
export function PeopleRefs({ items }: { items: AshiqRef[] }) {
  return (
    <CardGrid>
      {items.map((a, i) => (
        <article key={a.slug} className="person">
          <Medallion letter={a.glyph} tone={toneAt(i)} sizes="200px" bare />
          <h3>
            <Link className="card-link" to={paths.ashiq(a.slug)}>
              {a.displayName}
            </Link>
          </h3>
          <CardMarks of={a} />
        </article>
      ))}
    </CardGrid>
  );
}
