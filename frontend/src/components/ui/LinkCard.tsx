import { Link } from 'react-router-dom';

/** A small card that leads to a related record: its kind and its name. */
export function LinkCard({ kind, title, to }: { kind: string; title: string; to: string }) {
  return (
    <article className="text-card">
      <p className="kind">{kind}</p>
      <h3>
        <Link className="card-link" to={to}>
          {title}
        </Link>
      </h3>
    </article>
  );
}
