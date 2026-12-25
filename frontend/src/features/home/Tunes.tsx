import { Link } from 'react-router-dom';
import type { HavaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useTerm } from '../../lib/terms';

const BARS = [[20, 38, 26, 44, 30, 40], [12, 18, 14, 22, 16, 10], [44, 30, 44, 36, 44, 28], [24, 32, 20, 28, 34, 22]];

/** The four coloured cards of mockup V2Home. There they are moods; nothing
 * in the archive says which hava is sad, so they are the chosen havas. */
export function Tunes({ havas }: { havas: HavaCard[] }) {
  const term = useTerm();
  const { t } = useI18n();
  return (
    <ul className="tunes">
      {havas.slice(0, 4).map((h, i) => (
        <li key={h.id}>
          <Link to={paths.hava(h.slug)}>
            <span className="tune-bars" aria-hidden="true">
              {BARS[i]?.map((b, j) => <i key={j} style={{ height: b }} />)}
            </span>
            <span>
              <b>{h.name}</b>
              <small>{[term(h.group), h.ashiqs[0]?.displayName].filter(Boolean).join(' · ') || t('home.tunes.hava')}</small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
