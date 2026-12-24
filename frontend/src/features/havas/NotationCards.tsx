import { Link } from 'react-router-dom';
import type { Notation } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useI18n } from '../../i18n/context';

const NOTES = [[40, 56], [66, 72], [92, 48], [118, 64], [144, 40], [170, 60], [196, 52], [222, 44]] as const;

/** A drawn sheet, not the real notes: the same for every card. */
function Staff() {
  return (
    <svg viewBox="0 0 260 110" aria-hidden="true">
      {[30, 42, 54, 66, 78].map((y) => <line key={y} x1="20" x2="240" y1={y} y2={y} />)}
      {NOTES.map(([x, y]) => (
        <g key={x}>
          <ellipse cx={x} cy={y} rx="5" ry="4" transform={`rotate(-20 ${String(x)} ${String(y)})`} />
          <path d={`M${String(x + 5)} ${String(y)}V${String(y - 26)}`} />
        </g>
      ))}
    </svg>
  );
}

// The sheets of mockup S11.
export function NotationCards({ items }: { items: Notation[] }) {
  const { t } = useI18n();
  return (
    <div className="grid g4">
      {items.map((n) => (
        <article key={n.id} className="sheet">
          <Staff />
          <div>
            <h3>{n.hava ? <Link className="card-link" to={`${paths.hava(n.hava.slug)}#not`}>{n.title}</Link> : n.title}</h3>
            <p>{n.note ?? t('hava.notationSoon')}</p>
            <CardMarks of={n} />
          </div>
        </article>
      ))}
    </div>
  );
}
