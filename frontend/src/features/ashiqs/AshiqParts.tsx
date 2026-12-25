import { RichText } from '../../components/rich/RichText';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AshiqDetail, HavaRelation, LinkedHava, LinkedPublication, MediaCard as MediaCardData, Poem, Publication, Source } from '../../api/types';
import { paths } from '../../app/paths';
import { TieSourceLine } from '../../components/ui/TieSourceLine';
import { StatusBadge } from '../../components/ui/Badges';
import { SubState } from '../../components/ui/SubState';
import { HeadingLevelContext } from '../../components/ui/headingLevel';
import { toneAt } from '../../components/ui/tone';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { useSubList } from '../catalog/api';
import { MediaCard } from '../media/MediaCard';
import { PublicationRow } from '../library/PublicationRow';
import { AudioPlayer } from '../player/AudioPlayer';
import { PoemCard } from '../poems/PoemCard';
import { Part } from '../../components/ui/Part';
import { Pending } from '../../components/ui/Pending';
import { useTerm } from '../../lib/terms';

// Hava relations are shown separately (EM M2.3): created, performed and
// attributed are different claims with different evidence.
const relationTitle: Record<HavaRelation, MessageKey> = {
  created: 'profile.rel.created',
  performed: 'profile.rel.performed',
  attributed: 'profile.rel.attributed',
};

function Havas({ slug }: { slug: string }) {
  const term = useTerm();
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
                  <span className="muted">{term(h.group) || t('meta.groupUnknown')}</span>
                  <StatusBadge status={h.relationStatus} />
                  <TieSourceLine of={h} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

const SHOWN = 6;

/** The poems with their genres as pills (mockup S02). */
function Poems({ slug }: { slug: string }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const [genre, setGenre] = useState('');
  const q = useSubList<Poem>(`/ashiqs/${slug}/poems`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  const genres = [...new Set(items.map((p) => p.genre))];
  const shown = items.filter((p) => !genre || p.genre === genre).slice(0, SHOWN);
  return (
    <>
      {genres.length > 1 && (
        <div className="pills" role="group" aria-label={t('ashiqs.genre')}>
          {['', ...genres].map((g) => (
            <button key={g} type="button" className="pill" aria-pressed={g === genre} onClick={() => { setGenre(g); }}>
              {g ? taxonomy('poem_genre', g) : t('search.all')}
            </button>
          ))}
        </div>
      )}
      <div className="grid g3">
        {shown.map((p) => (
          <PoemCard key={p.id} poem={p} author={false} />
        ))}
      </div>
    </>
  );
}

function Media({ slug, name }: { slug: string; name: string }) {
  const q = useSubList<MediaCardData>(`/ashiqs/${slug}/media`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  const first = items.find((m) => m.files?.audio);
  return (
    <>
      {first?.files?.audio && (
        <div className="dark-player">
          <AudioPlayer title={first.title} subtitle={name} audio={first.files.audio} />
        </div>
      )}
      <div className="grid g2">
        {items.filter((m) => m !== first).map((m, i) => (
          <MediaCard key={m.id} media={m} tone={toneAt(i)} />
        ))}
      </div>
    </>
  );
}

const FIRST = 6;
const MORE = 24;

/** «Kitablar və məqalələr»: what they wrote and what is written about them.
 * The first ones, the rest on demand: hundreds made a page of 80 screens
 * (QA #228). */
function Publications({ slug }: { slug: string }) {
  const { t } = useI18n();
  const q = useSubList<LinkedPublication>(`/ashiqs/${slug}/publications`);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0) return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return (
    <>
      {([['author_of', 'profile.pubs.wrote'], ['about', 'profile.pubs.about']] as const).map(([rel, title]) => {
        const group = items.filter((p) => p.relation === rel);
        return group.length > 0 && (
          <section key={rel} className="rel-group" aria-label={t(title)}>
            <h3>{t(title)}</h3>
            <HeadingLevelContext.Provider value={4}><Books items={group} /></HeadingLevelContext.Provider>
          </section>
        );
      })}
    </>
  );
}

function Books({ items }: { items: Publication[] }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(FIRST);
  const list = useRef<HTMLUListElement>(null);
  const left = items.length - shown;
  const more = () => {
    setShown(shown + MORE);
    // The reader goes on at the first new one.
    window.setTimeout(() => { list.current?.children[shown]?.querySelector('a')?.focus(); }, 0);
  };
  return (
    <>
      <ul ref={list} className="books">
        {items.slice(0, shown).map((p, i) => <PublicationRow key={p.id} pub={p} tone={toneAt(i)} />)}
      </ul>
      {left > 0 && <p><button type="button" className="btn light" onClick={more}>{t('profile.pubs.more').replace('{n}', String(Math.min(left, MORE)))}</button></p>}
    </>
  );
}

export function SourcesList({ path }: { path: string }) {
  const q = useSubList<Source>(path);
  const items = q.data?.items ?? [];
  if (!q.isSuccess || items.length === 0)
    return <SubState loading={q.isPending} error={q.isError} empty={q.isSuccess} retry={() => void q.refetch()} />;
  return <Sources items={items} />;
}

export function Sources({ items }: { items: Source[] }) {
  const { t } = useI18n();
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

/** Everything the archive has of an ashiq, part after part. A part without
 * records is left out: nothing is promised that is not there. */
export function AshiqParts({ ashiq }: { ashiq: AshiqDetail }) {
  const { t, tn } = useI18n();
  const slug = encodeURIComponent(ashiq.slug);
  const c = ashiq.counts;
  return (
    <>
      <Part id="bio" title={t('profile.tab.bio')}>
        {ashiq.bio ? <RichText of={ashiq} field="bio" plain={ashiq.bio} /> : <Pending>{t('profile.bioPending')}</Pending>}
      </Part>
      {c.poems > 0 && (
        <Part id="seirler" title={t('profile.poems')} more={{ to: paths.poems({ author: ashiq.slug }), label: tn(c.poems, 'profile.poemsAll') }}>
          <Poems slug={slug} />
        </Part>
      )}
      {c.media > 0 && (
        <Part id="media" title={t('profile.media')}>
          <Media slug={slug} name={ashiq.displayName} />
        </Part>
      )}
      {c.havas > 0 && (
        <Part id="havalar" title={t('nav.havas')}>
          <Havas slug={slug} />
        </Part>
      )}
      {c.publications > 0 && (
        <Part id="nesrler" title={t('library.title')}>
          <Publications slug={slug} />
        </Part>
      )}
      {c.sources > 0 && (
        <Part id="menbeler" title={t('profile.tab.sources')}>
          <SourcesList path={`/ashiqs/${slug}/sources`} />
        </Part>
      )}
    </>
  );
}
