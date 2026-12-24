import { Link } from 'react-router-dom';
import type { AshiqCard, Lineage } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { chainOf } from './lineage';

function Person({ a, main }: { a: AshiqCard; main?: boolean }) {
  return (
    <Link className={main ? 'chain-one main' : 'chain-one'} to={paths.ashiq(a.slug)}>
      <span aria-hidden="true">{a.glyph}</span>
      <span>
        <b>{a.displayName}</b>
        <small>{[a.period, a.places[0]?.name].filter(Boolean).join(' · ')}</small>
      </span>
    </Link>
  );
}

const SHOWN = 4;

/** «Söz ustaddan şəyirdə belə keçib» (mockup V2Home). */
export function LineageChain({ data }: { data: Lineage }) {
  const { t } = useI18n();
  const c = chainOf(data);
  if (!c) return <p className="muted">{t('lineage.empty')}</p>;
  return (
    <div className="chain">
      {c.top && <Person a={c.top.ashiq} />}
      {c.top && <i aria-hidden="true" />}
      <Person a={c.middle.ashiq} main />
      <i className="fork" aria-hidden="true" />
      <ul>
        {c.pupils.slice(0, SHOWN).map((p) => (
          <li key={p.ashiq.slug}>
            <Link to={paths.ashiq(p.ashiq.slug)}>
              <b>{p.ashiq.displayName}</b>
              <small>{t('lineage.pupil')}</small>
            </Link>
          </li>
        ))}
      </ul>
      {c.pupils.length > SHOWN && <p>{t('lineage.more').replace('{n}', String(c.pupils.length - SHOWN))}</p>}
    </div>
  );
}
