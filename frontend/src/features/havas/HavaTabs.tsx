import { RichText } from '../../components/rich/RichText';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import type { HavaDetail, HavaRelation, MediaCard as MediaCardData, Notation, Poem, Publication } from '../../api/types';
import { paths } from '../../app/paths';
import { StatusBadge } from '../../components/ui/Badges';
import { LinkedAshiqs } from '../../components/ui/LinkedAshiqs';
import { SubState } from '../../components/ui/SubState';
import { toneAt } from '../../components/ui/tone';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { SourcesList } from '../ashiqs/AshiqTabs';
import { useSubList } from '../catalog/api';
import { PublicationCard } from '../library/PublicationCard';
import { MediaCard } from '../media/MediaCard';
import { Pending } from '../../components/ui/Pending';

export type HavaTab = 'pasport' | 'ifalar' | 'not' | 'seirler' | 'nesrler' | 'menbeler';

const relationTitle: Record<HavaRelation, MessageKey> = {
  created: 'hava.rel.created',
  performed: 'hava.rel.performed',
  attributed: 'hava.rel.attributed',
};

function Passport({ hava }: { hava: HavaDetail }) {
  const { t } = useI18n();
  const { option } = useLabels();
  // Missing passport fields read «—», not a column of «Məlum deyil» (EM 23.12).
  const v = (x: string | null | undefined) => x || '—';
  return (
    <>
      <dl className="kv kv--wide">
        <dt>{t('profile.altNames')}</dt>
        <dd>{hava.altNames.length ? hava.altNames.join(', ') : '—'}</dd>
        <dt>{t('havas.group')}</dt>
        <dd>{v(hava.group)}</dd>
        <dt>{t('hava.tuning')}</dt>
        <dd>{v(hava.tuning)}</dd>
        <dt>{t('hava.poemForm')}</dt>
        <dd>{v(hava.poemForm)}</dd>
        <dt>{t('hava.region')}</dt>
        <dd>{v(hava.region)}</dd>
        <dt>{t('hava.mode')}</dt>
        <dd>{v(hava.mode)}</dd>
        <dt>{t('hava.meter')}</dt>
        <dd>{v(hava.meter)}</dd>
        <dt>{t('hava.origin')}</dt>
        <dd>{v(hava.origin)}</dd>
        <dt>{t('havas.materials')}</dt>
        <dd>{hava.features.map((f) => option('havaFeatures', f)).join(', ') || '—'}</dd>
        <dt>{t('nav.ashiqs.instruments')}</dt>
        <dd>
          {hava.instruments.length === 0
            ? '—'
            : hava.instruments.map((ins, i) => (
                <Fragment key={ins.slug}>
                  {i > 0 && ', '}
                  <Link to={paths.instrument(ins.slug)}>{ins.title}</Link>
                </Fragment>
              ))}
        </dd>
      </dl>
      <div className="passport-text">{hava.description ? <RichText of={hava} field="description" plain={hava.description} /> : <div className="prose"><Pending>{t('hava.descriptionPending')}</Pending></div>}</div>
      {(['created', 'performed', 'attributed'] as const).map((rel) => {
        const group = hava.ashiqs.filter((a) => a.relation === rel);
        return (
          group.length > 0 && (
            <section key={rel} className="rel-group" aria-label={t(relationTitle[rel])}>
              <h2>{t(relationTitle[rel])}</h2>
              <LinkedAshiqs items={group} empty={t('profile.noData')} />
            </section>
          )
        );
      })}
    </>
  );
}

function Recordings({ slug }: { slug: string }) {
  const q = useSubList<MediaCardData>(`/havas/${slug}/recordings`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <div className="grid g2">
      {items.map((m, i) => (
        <MediaCard key={m.id} media={m} tone={toneAt(i)} />
      ))}
    </div>
  );
}

function Notations({ slug }: { slug: string }) {
  const q = useSubList<Notation>(`/havas/${slug}/notations`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return <NotationRows items={items} />;
}

export function NotationRows({ items, showHava = false }: { items: Notation[]; showHava?: boolean }) {
  const { t } = useI18n();
  return (
    <ul className="rows">
      {items.map((n) => (
        <li key={n.id}>
          <span>
            <b>{n.title}</b>
            {n.note && <span className="muted"> — {n.note}</span>}
          </span>
          {showHava && n.hava && (
            <span className="muted">
              {t('profile.sungTo')} <Link to={paths.hava(n.hava.slug)}>{n.hava.name}</Link>
            </span>
          )}
          <span className="muted small">{t('hava.notationSoon')}</span>
          <StatusBadge status={n.sourceStatus} />
        </li>
      ))}
    </ul>
  );
}

function Poems({ slug }: { slug: string }) {
  const { taxonomy } = useLabels();
  const q = useSubList<Poem>(`/havas/${slug}/poems`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <ul className="rows">
      {items.map((p) => (
        <li key={p.id}>
          <Link to={paths.poem(p.slug)}>{p.title}</Link>
          <span className="muted">
            {taxonomy('poem_genre', p.genre)}
            {p.author && (
              <>
                {' · '}
                <Link to={paths.ashiq(p.author.slug)}>{p.author.displayName}</Link>
              </>
            )}
          </span>
          <StatusBadge status={p.sourceStatus} />
        </li>
      ))}
    </ul>
  );
}

function Publications({ slug }: { slug: string }) {
  const q = useSubList<Publication>(`/havas/${slug}/publications`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <div className="grid g2">
      {items.map((p, i) => (
        <PublicationCard key={p.id} pub={p} tone={toneAt(i)} />
      ))}
    </div>
  );
}

export function HavaTabContent({ tab, hava }: { tab: HavaTab; hava: HavaDetail }) {
  const slug = encodeURIComponent(hava.slug);
  switch (tab) {
    case 'ifalar':
      return <Recordings slug={slug} />;
    case 'not':
      return <Notations slug={slug} />;
    case 'seirler':
      return <Poems slug={slug} />;
    case 'nesrler':
      return <Publications slug={slug} />;
    case 'menbeler':
      return <SourcesList path={`/havas/${slug}/sources`} />;
    default:
      return <Passport hava={hava} />;
  }
}
