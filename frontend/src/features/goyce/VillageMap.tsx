import { useQuery } from '@tanstack/react-query';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { paths } from '../../app/paths';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { GoyceMap } from './GoyceMap';
import { countPerPlace, isPlaced, matches, names } from './onMap';

/** The map with the list of villages beside it (mockup S13). The list has
 * every place, the map only those whose position is known. */
export function VillageMap() {
  const { t, tn } = useI18n();
  const { option } = useLabels();
  const id = useId();
  const places = useQuery(queries.places());
  const counts = useQuery(queries.ashiqsPerPlace());
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string>();
  const [period, setPeriod] = useState('');
  const [ashiq, setAshiq] = useState('');
  const ashiqs = useQuery(queries.allAshiqs());
  const people = ashiqs.data;
  const periods = useMemo(() => [...new Set((people ?? []).flatMap((a) => a.period ?? []))].sort((a, b) => a.localeCompare(b, 'az')), [people]);
  const only = useMemo(
    () => (people && (period || ashiq) ? countPerPlace(people.filter((a) => (!period || a.period === period) && (!ashiq || a.slug === ashiq))) : undefined),
    [people, period, ashiq],
  );
  if (places.isError) return <ErrorBlock onRetry={() => void places.refetch()} />;
  const count = (p: Place) => (only ?? counts.data)?.get(p.slug) ?? 0;
  const list = (places.data?.items ?? [])
    .filter((p) => p.level !== 'mahal' && matches(p, text) && (!only || count(p) > 0))
    .sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name, 'az'));
  return (
    <div className="village-map">
      <GoyceMap listed only={only} found={text ? list.find(isPlaced)?.slug : chosen} onChoose={(slug) => { setText(''); setChosen(slug); }} />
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
        {people && people.length > 0 && (
          <div className="map-filters">
            {periods.length > 0 && (
              <label>
                {t('map.period')}
                <select value={period} onChange={(e) => { setPeriod(e.target.value); setAshiq(''); setChosen(undefined); }}>
                  <option value="">{t('map.any')}</option>
                  {periods.map((x) => <option key={x}>{x}</option>)}
                </select>
              </label>
            )}
            <label>
              {t('map.ashiq')}
              <select value={ashiq} onChange={(e) => { setAshiq(e.target.value); setChosen(undefined); }}>
                <option value="">{t('map.any')}</option>
                {people.filter((a) => a.places.length > 0 && (!period || a.period === period)).map((a) => <option key={a.id} value={a.slug}>{a.displayName}</option>)}
              </select>
            </label>
          </div>
        )}
        {list.length > 0 && (
          // A long list scrolls inside the card, so the keyboard must reach it.
          <ul className="village-rows" tabIndex={0} aria-label={t('goyce.villages')}>
            {list.map((p) => (
              <li key={p.id}>
                <Link to={paths.place(p.slug)} onFocus={() => { if (!text && isPlaced(p)) setChosen(p.slug); }}>
                  {names(p).main}
                  {p.level === 'kend' && !isPlaced(p) && <small>{t('map.unplaced')}</small>}
                </Link>
                <span>{count(p) > 0 ? tn(count(p), 'goyce.ashiqWord') : option('placeLevels', p.level)}</span>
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
