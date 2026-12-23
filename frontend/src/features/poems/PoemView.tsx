import { Link } from 'react-router-dom';
import type { Poem, PoemText } from '../../api/types';
import { availableLayers, LAYERS, layerLabel } from './layers';
import { paths } from '../../app/paths';
import { Marks, RightsBadge, StatusBadge } from '../../components/ui/Badges';
import { PageHead } from '../../components/ui/PageHead';
import { Tabs } from '../../components/ui/Tabs';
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

export function PoemView({ poem }: { poem: Poem }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <article>
      <PageHead crumbs={[{ label: t('nav.poems'), to: paths.poems() }, { label: poem.title }]} eyebrow={taxonomy('poem_genre', poem.genre)}
        title={poem.title}
        head={{ type: 'article', description: describe(taxonomy('poem_genre', poem.genre), poem.author?.displayName, poem.topic) }}
      >
        <div className="phead-badges">
          <StatusBadge status={poem.sourceStatus} />
          <RightsBadge rights={poem.rights} />
          <Marks of={poem} />
        </div>
      </PageHead>
      <div className="wrap prof">
        <div className="prof-main">
          <Layers text={poem.text} />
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
        </aside>
      </div>
    </article>
  );
}
