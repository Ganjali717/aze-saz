import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks } from '../../components/ui/Badges';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';

// «Göyçənin rayonları» (TZ v2 §3.B.2): every rayon with its villages —
// historical and modern name and the number of ashiqs born there. Villages
// whose rayon is not established are listed after the rayons.
export function Districts() {
  const { t, tn } = useI18n();
  const places = useQuery(queries.places());
  const counts = useQuery(queries.ashiqsPerPlace());
  if (places.isPending) return <div className="sub-skeleton skeleton" aria-busy="true" />;
  if (places.isError) return <ErrorBlock onRetry={() => void places.refetch()} />;
  const items = places.data.items;
  if (items.length === 0) return <p className="muted">{t('profile.emptyTab')}</p>;

  const byParent = new Map<string, Place[]>();
  for (const p of items) if (p.parentId) byParent.set(p.parentId, [...(byParent.get(p.parentId) ?? []), p]);
  const rayons = items.filter((p) => p.level === 'rayon');
  const loose = items.filter((p) => p.level === 'kend' && !rayons.some((r) => r.id === p.parentId));
  const count = (p: Place) => counts.data?.get(p.slug) ?? 0;

  const villages = (list: Place[]) =>
    list.length === 0 ? (
      <p className="muted">{t('profile.emptyTab')}</p>
    ) : (
      <ul className="village-list">
        {list.map((v) => (
          <li key={v.id}>
            <Link to={paths.place(v.slug)}>{v.name}</Link>
            <span className="village-names">
              {v.historicalName && v.historicalName !== v.name && <span>{v.historicalName}</span>}
              {v.modernName && (
                <span>
                  {t('place.modernName')}: {v.modernName}
                </span>
              )}
            </span>
            <span className="village-count" title={t('goyce.ashiqsBorn')}>
              {tn(count(v), 'goyce.ashiqWord')}
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="districts">
      {rayons.map((r) => {
        const list = (byParent.get(r.id) ?? []).filter((p) => p.level === 'kend');
        return (
          <section key={r.id} className="district" aria-labelledby={`rayon-${r.slug}`}>
            <h3 id={`rayon-${r.slug}`}>
              <Link to={paths.place(r.slug)}>{r.name}</Link> <Marks of={r} />
            </h3>
            <p className="muted small">
              {tn(list.length, 'goyce.villageWord')} · {tn(count(r), 'goyce.ashiqWord')}
              {r.modernName && ` · ${t('place.modernName')}: ${r.modernName}`}
            </p>
            {villages(list)}
          </section>
        );
      })}
      {loose.length > 0 && (
        <section className="district" aria-labelledby="rayon-none">
          <h3 id="rayon-none">{t('goyce.noRayon')}</h3>
          {villages(loose)}
        </section>
      )}
    </div>
  );
}
