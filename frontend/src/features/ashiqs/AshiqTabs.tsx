import { Link } from 'react-router-dom';
import type { AshiqDetail, HavaRelation, LinkedHava, MediaCard as MediaCardData, Poem, Publication, Source } from '../../api/types';
import { paths } from '../../app/paths';
import { StatusBadge } from '../../components/ui/Badges';
import { toneAt } from '../../components/ui/tone';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { useSubList } from '../catalog/api';
import { MediaCard } from '../media/MediaCard';
import { PublicationCard } from '../library/PublicationCard';

export type AshiqTab = 'bio' | 'havalar' | 'seirler' | 'media' | 'nesrler' | 'menbeler';

function SubState({ loading, error, empty, retry }: { loading: boolean; error: boolean; empty: boolean; retry: () => void }) {
  const { t } = useI18n();
  if (loading) return <div className="sub-skeleton skeleton" aria-busy="true" />;
  if (error)
    return (
      <div className="notice" role="alert">
        {t('list.error')}{' '}
        <button type="button" className="link" onClick={retry}>
          {t('common.retry')}
        </button>
      </div>
    );
  if (empty) return <p className="muted">{t('profile.emptyTab')}</p>;
  return null;
}

// Hava relations are shown separately (EM M2.3): created, performed and
// attributed are different claims with different evidence.
const relationTitle: Record<HavaRelation, MessageKey> = {
  created: 'profile.rel.created',
  performed: 'profile.rel.performed',
  attributed: 'profile.rel.attributed',
};

function HavasTab({ slug }: { slug: string }) {
  const { t } = useI18n();
  const q = useSubList<LinkedHava>(`/ashiqs/${slug}/havas`);
  const items = q.data?.items ?? [];
  const state = <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess && items.length === 0} retry={() => void q.refetch()} />;
  if (!q.isSuccess || items.length === 0) return state;
  return (
    <>
      {(['created', 'performed', 'attributed'] as const).map((rel) => {
        const group = items.filter((h) => h.relation === rel);
        if (group.length === 0) return null;
        return (
          <section key={rel} className="rel-group" aria-label={t(relationTitle[rel])}>
            <h3>{t(relationTitle[rel])}</h3>
            <ul className="rows">
              {group.map((h) => (
                <li key={h.id}>
                  <Link to={paths.hava(h.slug)}>{h.name}</Link>
                  <span className="muted">{h.group ?? t('meta.groupUnknown')}</span>
                  <StatusBadge status={h.relationStatus} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function PoemsTab({ slug }: { slug: string }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const q = useSubList<Poem>(`/ashiqs/${slug}/poems`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0)
    return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <ul className="rows">
      {items.map((p) => (
        <li key={p.id}>
          <Link to={paths.poem(p.slug)}>{p.title}</Link>
          <span className="muted">
            {taxonomy('poem_genre', p.genre)}
            {p.hava && (
              <>
                {' · '}
                {t('profile.sungTo')}: <Link to={paths.hava(p.hava.slug)}>{p.hava.name}</Link>
              </>
            )}
          </span>
          <StatusBadge status={p.sourceStatus} />
        </li>
      ))}
    </ul>
  );
}

function MediaTab({ slug }: { slug: string }) {
  const q = useSubList<MediaCardData>(`/ashiqs/${slug}/media`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0)
    return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <div className="grid g2">
      {items.map((m, i) => (
        <MediaCard key={m.id} media={m} tone={toneAt(i)} />
      ))}
    </div>
  );
}

function PublicationsTab({ slug }: { slug: string }) {
  const q = useSubList<Publication>(`/ashiqs/${slug}/publications`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0)
    return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <div className="grid g2">
      {items.map((p, i) => (
        <PublicationCard key={p.id} pub={p} tone={toneAt(i)} />
      ))}
    </div>
  );
}

export function SourcesList({ path }: { path: string }) {
  const { t } = useI18n();
  const q = useSubList<Source>(path);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0)
    return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <ol className="sources">
      {items.map((s) => (
        <li key={s.id}>
          <b>{s.title}</b>
          {s.citation && <span className="muted"> — {s.citation}</span>}
          {s.url && (
            <>
              {' '}
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {t('profile.sourceLink')}
              </a>
            </>
          )}{' '}
          <StatusBadge status={s.sourceStatus} />
        </li>
      ))}
    </ol>
  );
}

export function AshiqTabContent({ tab, ashiq }: { tab: AshiqTab; ashiq: AshiqDetail }) {
  const { t } = useI18n();
  const slug = encodeURIComponent(ashiq.slug);
  switch (tab) {
    case 'havalar':
      return <HavasTab slug={slug} />;
    case 'seirler':
      return <PoemsTab slug={slug} />;
    case 'media':
      return <MediaTab slug={slug} />;
    case 'nesrler':
      return <PublicationsTab slug={slug} />;
    case 'menbeler':
      return <SourcesList path={`/ashiqs/${slug}/sources`} />;
    default:
      return ashiq.bio ? <div className="prose">{ashiq.bio}</div> : <p className="muted">{t('profile.bioPending')}</p>;
  }
}
