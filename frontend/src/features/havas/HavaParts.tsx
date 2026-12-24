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
import { SourcesList } from '../ashiqs/AshiqParts';
import { Part } from '../../components/ui/Part';
import { useSubList } from '../catalog/api';
import { PublicationRow } from '../library/PublicationRow';
import { PoemCard } from '../poems/PoemCard';
import { MediaCard } from '../media/MediaCard';
import { Pending } from '../../components/ui/Pending';

const relationTitle: Record<HavaRelation, MessageKey> = {
  created: 'hava.rel.created',
  performed: 'hava.rel.performed',
  attributed: 'hava.rel.attributed',
};

/** The facts of a hava for the right column. */
export function HavaFacts({ hava }: { hava: HavaDetail }) {
  const { t } = useI18n();
  const { option } = useLabels();
  // Missing passport fields read «—», not a column of «Məlum deyil» (EM 23.12).
  const v = (x: string | null | undefined) => x || '—';
  return (
    <dl className="kv">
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
  );
}

/** Who created it, who performs it, whom it is ascribed to: apart, each
 * claim has its own evidence. */
export function HavaPeople({ hava }: { hava: HavaDetail }) {
  const { t } = useI18n();
  return (
    <>
      {(['created', 'performed', 'attributed'] as const).map((rel) => {
        const group = hava.ashiqs.filter((a) => a.relation === rel);
        return (
          group.length > 0 && (
            <section key={rel} className="rel-group" aria-label={t(relationTitle[rel])}>
              <h3>{t(relationTitle[rel])}</h3>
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
  const q = useSubList<Poem>(`/havas/${slug}/poems`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <div className="grid g3">
      {items.map((p) => (
        <PoemCard key={p.id} poem={p} />
      ))}
    </div>
  );
}

function Publications({ slug }: { slug: string }) {
  const q = useSubList<Publication>(`/havas/${slug}/publications`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <ul className="books">
      {items.map((p, i) => (
        <PublicationRow key={p.id} pub={p} tone={toneAt(i)} />
      ))}
    </ul>
  );
}

/** What there is of a hava, part after part (mockup S04). */
export function HavaParts({ hava }: { hava: HavaDetail }) {
  const { t } = useI18n();
  const slug = encodeURIComponent(hava.slug);
  const c = hava.counts;
  return (
    <>
      {c.recordings > 0 && <Part id="ifalar" title={t('hava.tab.recordings')}><Recordings slug={slug} /></Part>}
      <Part id="pasport" title={t('hava.about')}>
        {hava.description ? <RichText of={hava} field="description" plain={hava.description} /> : <Pending>{t('hava.descriptionPending')}</Pending>}
        <HavaPeople hava={hava} />
      </Part>
      {c.notations > 0 && <Part id="not" title={t('nav.havas.notations')}><Notations slug={slug} /></Part>}
      {c.poems > 0 && <Part id="seirler" title={t('hava.poems')}><Poems slug={slug} /></Part>}
      {c.publications > 0 && <Part id="nesrler" title={t('profile.tab.publications')}><Publications slug={slug} /></Part>}
      {c.sources > 0 && <Part id="menbeler" title={t('profile.tab.sources')}><SourcesList path={`/havas/${slug}/sources`} /></Part>}
    </>
  );
}
