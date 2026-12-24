import { Link } from 'react-router-dom';

/** The parts of a section as pills in the dark head. */
export function SubNav({ label, items }: { label: string; items: { to: string; label: string; current: boolean }[] }) {
  return (
    <nav className="phead-tools" aria-label={label}>
      <ul className="pills">
        {items.map((i) => (
          <li key={i.to}>
            <Link className="pill" to={i.to} aria-current={i.current ? 'page' : undefined}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
