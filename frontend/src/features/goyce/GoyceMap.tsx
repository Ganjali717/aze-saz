import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { LAKE, W, H } from './mapShape';
import { onMap } from './onMap';
import './map.css';

const LABELS = 8;

/** «Göyçə xəritəsi» (mockups V2Home, S13Goyce): the villages where they are,
 * the lake as a sketch. Everything on it is also in the list of districts. */
export function GoyceMap({ found, onChoose }: { found?: string; onChoose?: (slug: string) => void }) {
  const { t } = useI18n();
  const places = useQuery(queries.places());
  const counts = useQuery(queries.ashiqsPerPlace());
  const [chosen, setChosen] = useState<string | null>(null);
  const count = (p: Place) => counts.data?.get(p.slug) ?? 0;
  const dots = (places.data?.items ?? [])
    .flatMap((p) => {
      const at = onMap(p);
      return at ? [{ p, ...at }] : [];
    })
    .sort((a, b) => count(b.p) - count(a.p) || a.p.name.localeCompare(b.p.name));
  if (places.isPending) return <div className="goyce-map skeleton" aria-busy="true" />;
  if (dots.length === 0) return null;
  const now = dots.find((d) => d.p.slug === (found ?? chosen)) ?? dots[0];
  return (
    <div className="goyce-map">
      <svg viewBox={`0 0 ${String(W)} ${String(H)}`} aria-hidden="true" preserveAspectRatio="none">
        <path className="lake" d={LAKE} />
        <text x="478" y="300" transform="rotate(38 478 300)">{t('map.lake')}</text>
      </svg>
      <ul aria-label={t('map.label')}>
        {dots.map((d, i) => (
          <li key={d.p.id} style={{ left: `${String((d.x / W) * 100)}%`, top: `${String((d.y / H) * 100)}%` }}>
            <button type="button" aria-pressed={d === now} className={i < LABELS && count(d.p) > 0 ? 'named' : undefined} onClick={() => { setChosen(d.p.slug); onChoose?.(d.p.slug); }}>
              <span>{d.p.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {now && (
        <p className="goyce-map-card" role="status">
          <Link to={paths.place(now.p.slug)}>{now.p.name}</Link>
          <span>{[now.p.modernName !== now.p.name && now.p.modernName, `${String(count(now.p))} ${t('goyce.ashiqWord')}`].filter(Boolean).join(' · ')}</span>
        </p>
      )}
      <small>{t('map.sketch')}</small>
    </div>
  );
}
