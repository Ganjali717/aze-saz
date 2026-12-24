import { Fragment, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { Poem, PoemText } from '../../api/types';
import { availableLayers, LAYERS, layerLabel } from './layers';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { CopyButton } from '../../components/ui/CopyButton';
import { LinkCard } from '../../components/ui/LinkCard';
import { PageHead } from '../../components/ui/PageHead';
import { Part, SideCard } from '../../components/ui/Part';
import { Tabs } from '../../components/ui/Tabs';
import { useSubList } from '../catalog/api';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { describe } from '../../lib/head';
import { useTabParam } from '../../lib/useTabParam';
import { Pending } from '../../components/ui/Pending';

function Layers({ text }: { text: PoemText }) {
  const { t } = useI18n();
  const layers = availableLayers(text);
  const [tab, select] = useTabParam(layers.length ? layers : LAYERS);
  if (layers.length === 0) return <Pending>{t('poem.textPending')}</Pending>;
  return (
    <Tabs tabs={layers.map((l) => ({ id: l, label: t(layerLabel[l]) }))} selected={tab} label={t('poem.layers')} onSelect={select}>
      {tab === 'variants' ? (
        <ol className="variants">
          {text.variants.map((v, i) => (
            <li key={`${v.sourceId}-${String(i)}`}>
              <p className="variant-src">
                {t('poem.variantSource')}: {v.sourceId}
              </p>
              <div className="verse">{v.text}</div>
            </li>
          ))}
        </ol>
      ) : (
        <div className="verse" lang={tab === 'transcription' ? undefined : 'az'}>
          {text[tab]}
        </div>
      )}
    </Tabs>
  );
}

const SIZES = [1.3125, 1.5, 1.75, 2.125] as const; // rem

/** The text with its tools: size of the letters, copy, print (mockup S06). */
function TextCard({ poem }: { poem: Poem }) {
  const { t } = useI18n();
  const [size, setSize] = useState(2);
  const layers = availableLayers(poem.text);
  const plain = poem.text.published ?? poem.text.normalized ?? poem.text.original ?? poem.text.transcription;
  return (
    <div className="poem-card" style={{ '--verse': `${String(SIZES[size])}rem` } as CSSProperties}>
      <Layers text={poem.text} />
      {layers.length > 0 && (
        <div className="poem-tools">
          <button type="button" className="btn light" aria-label={t('poem.smaller')} disabled={size === 0} onClick={() => { setSize(size - 1); }}>
            A−
          </button>
          <button type="button" className="btn light" aria-label={t('poem.larger')} disabled={size === SIZES.length - 1} onClick={() => { setSize(size + 1); }}>
            A+
          </button>
          {plain && <CopyButton text={`${poem.title}\n\n${plain}${poem.author ? `\n\n${poem.author.displayName}` : ''}`} label={t('poem.copy')} />}
          <button type="button" className="btn light" onClick={() => { window.print(); }}>
            {t('poem.print')}
          </button>
        </div>
      )}
    </div>
  );
}

function Others({ author, slug }: { author: string; slug: string }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const q = useSubList<Poem>(`/ashiqs/${encodeURIComponent(author)}/poems`);
  const items = (q.data?.items ?? []).filter((p) => p.slug !== slug).slice(0, 5);
  if (items.length === 0) return null;
  return (
    <SideCard title={t('poem.others')}>
      <dl className="kv">
        {items.map((p) => (
          <Fragment key={p.id}>
            <dt>{taxonomy('poem_genre', p.genre)}</dt>
            <dd>
              <Link to={paths.poem(p.slug)}>{p.title}</Link>
            </dd>
          </Fragment>
        ))}
      </dl>
    </SideCard>
  );
}

export function PoemView({ poem }: { poem: Poem }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <article>
      <PageHead crumbs={[{ label: t('nav.poems'), to: paths.poems() }, { label: poem.title }]} eyebrow={[taxonomy('poem_genre', poem.genre), poem.author?.displayName].filter(Boolean).join(' · ')}
        title={poem.title}
        head={{ type: 'article', description: describe(taxonomy('poem_genre', poem.genre), poem.author?.displayName, poem.topic) }}
      >
        <div className="phead-badges">
          <StatusBadge status={poem.sourceStatus} />
          <RightsBadge rights={poem.rights} />
          <Marks of={poem} />
        </div>
      </PageHead>
      <div className="wrap profile-body prof">
        <div className="prof-main">
          <TextCard poem={poem} />
          {poem.hava && (
            <Part id="hava" title={t('poem.hava')}>
              <div className="grid g3">
                <LinkCard kind={t('hava.one')} title={poem.hava.name} to={paths.hava(poem.hava.slug)} />
              </div>
            </Part>
          )}
          {poem.isEpic && poem.chapters.length > 0 && (
            <section className="rel-group" aria-label={t('poem.chapters')}>
              <h3>{t('poem.chapters')}</h3>
              <ol className="chapters">
                {poem.chapters.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <aside className="prof-side" aria-label={t('profile.facts')}>
          <SideCard title={t('poem.lyric')}>
          <dl className="kv">
            <dt>{t('poems.author')}</dt>
            <dd>{poem.author ? <Link to={paths.ashiq(poem.author.slug)}>{poem.author.displayName}</Link> : t('poems.authorUnknown')}</dd>
            <dt>{t('ashiqs.genre')}</dt>
            <dd>
              <Link to={paths.poems({ genre: poem.genre })}>{taxonomy('poem_genre', poem.genre)}</Link>
            </dd>
            <dt>{t('poems.topic')}</dt>
            <dd>{poem.topic ? <Link to={paths.poems({ topic: poem.topic })}>{poem.topic}</Link> : t('poems.topicUnknown')}</dd>
            <dt>{t('poems.hava')}</dt>
            <dd>{poem.hava ? <Link to={paths.hava(poem.hava.slug)}>{poem.hava.name}</Link> : '—'}</dd>
            <dt>{t('poem.kind')}</dt>
            <dd>{poem.isEpic ? t('poem.epic') : t('poem.lyric')}</dd>
          </dl>
          </SideCard>
          {poem.author && <Others author={poem.author.slug} slug={poem.slug} />}
        </aside>
      </div>
    </article>
  );
}
