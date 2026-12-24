import { Link } from 'react-router-dom';
import type { NamedRef } from '../../api/types';
import { Icon } from './Icon';
import { ArrowLeft, ArrowRight } from './icons';

export function PrevNext({ prev, next, to, label }: { prev: NamedRef | null; next: NamedRef | null; to: (slug: string) => string; label: string }) {
  if (!prev && !next) return null;
  return (
    <nav className="prevnext" aria-label={label}>
      {prev ? (
        <Link to={to(prev.slug)} rel="prev">
          <Icon of={ArrowLeft} size={16} side="before" />{prev.title}
        </Link>
      ) : (
        <span />
      )}
      {next && (
        <Link to={to(next.slug)} rel="next">
          {next.title}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
      )}
    </nav>
  );
}
