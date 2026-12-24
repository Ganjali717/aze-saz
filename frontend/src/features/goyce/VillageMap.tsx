import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { paths } from '../../app/paths';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { GoyceMap } from './GoyceMap';
import { matches } from './onMap';

/** The map with the list of villages beside it (mockup S13). The list has
 * every place, the map only those whose position is known. */
export function VillageMap() {
  const { t } = useI18n();
  const { option } = useLabels();
  const id = useId();
  const places = useQuery(queries.places());
  const counts = useQuery(queries.ashiqsPerPlace());
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string>();
  if (places.isError) return <ErrorBlock onRetry={() => void places.refetch()} />;
  const count = (p: Place) => counts.data?.get(p.slug) ?? 0;
  const list = (places.data?.items ?? [])
    .filter((p) => p.level !== 'mahal' && matches(p, text))
    .sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, 'az'));
  return (
    <div className="village-map">
      <GoyceMap found={text ? list[0]?.slug : chosen} onChoose={(slug) => { setText(''); setChosen(slug); }} />
      <section className="side-card" aria-labelledby={`${id}-t`}>
        <h2 id={`${id}-t`}>{t('goyce.villages')}</h2>
        <div className="list-search">
          <label htmlFor={id} className="sr-only">
            {t('goyce.villageName')}
          </label>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M20 20l-4.2-4.2" />
          </svg>
          <input id={id} type="search" autoComplete="off" placeholder={t('goyce.villageName')} value={text} onChange={(e) => { setText(e.target.value); }} />
        </div>
        {list.length > 0 && (
          // A long list scrolls inside the card, so the keyboard must reach it.
          <ul className="village-rows" tabIndex={0} aria-label={t('goyce.villages')}>
            {list.map((p) => (
              <li key={p.id}>
                <Link to={paths.place(p.slug)}>{p.name}</Link>
                <span>{count(p) > 0 ? `${String(count(p))} ${t('goyce.ashiqWord')}` : option('placeLevels', p.level)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="village-none" role="status">
          {places.isSuccess && list.length === 0 ? t('goyce.villageNone') : ''}
        </p>
      </section>
    </div>
  );
}
