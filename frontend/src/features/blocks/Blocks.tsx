import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { HavaCard, MediaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { Emphasis } from '../../components/ui/Emphasis';
import { RichDoc } from '../../components/rich/RichText';
import { RichMedia } from '../../components/rich/RichMedia';
import { useI18n } from '../../i18n/context';
import { useLineage } from '../ashiqs/api';
import { LineageChain } from '../ashiqs/LineageChain';
import { MapSection } from '../goyce/MapSection';
import { useHome } from '../home/api';
import { AshiqOfWeek } from '../home/AshiqOfWeek';
import { HavaOfWeek } from '../home/HavaOfWeek';
import { Hero } from '../home/Hero';
import { HomeSearch } from '../home/HomeSearch';
import { QuickAccess } from '../home/QuickAccess';
import { SazAnatomy } from '../home/SazAnatomy';
import { SubmitCall } from '../home/SubmitCall';
import { Tunes } from '../home/Tunes';
import { VerseOfDay } from '../home/VerseOfDay';
import { isExternal, pick, type L10n, type NavLinkDoc } from '../nav/applyMenu';
import { Cards } from './cards';
import type { Block, BlockData, PageView } from './types';
import '../catalog/catalog.css';
import '../home/home.css';
import './blocks.css';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, ArrowUpRight } from '../../components/ui/icons';

const useText = () => {
  const { lang } = useI18n();
  return (l: L10n | undefined) => (l ? pick(l, lang) : '');
};

function Buttons({ links, first = 'btn' }: { links?: NavLinkDoc[]; first?: string }) {
  const text = useText();
  if (!links?.length) return null;
  return (
    <div className="actions">
      {links.map((l, i) => {
        const cls = i === 0 ? first : 'btn ghost';
        return isExternal(l.to) ? (
          <a key={i} className={cls} href={l.to} target="_blank" rel="noopener noreferrer">
            {text(l.label)}<Icon of={ArrowUpRight} size={16} side="after" />
          </a>
        ) : (
          <Link key={i} className={cls} to={l.to}>
            {text(l.label)}<Icon of={ArrowRight} size={16} side="after" />
          </Link>
        );
      })}
    </div>
  );
}

function Shell({ b, children }: { b: Block; children: ReactNode }) {
  const text = useText();
  const heading = text(b.heading);
  const id = `blok-${b.id}`;
  const more = b.buttons?.[0];
  return (
    <section className={b.tinted ? 'blk blk--tinted' : 'blk'} aria-labelledby={heading ? id : undefined}>
      <div className="wrap">
        {(heading || b.eyebrow) && (
          <div className="sec-head">
            <div>
              {b.eyebrow && <p className="eyebrow">{text(b.eyebrow)}</p>}
              {heading && <h2 id={id}>{heading}</h2>}
            </div>
            {more && (
              <Link className="link" to={more.to}>
                {text(more.label)}<Icon of={ArrowRight} size={16} side="after" />
              </Link>
            )}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

function HeroBlock({ b, media, first }: { b: Block; media?: MediaCard; first: boolean }) {
  const text = useText();
  const H = first ? 'h1' : 'h2';
  const img = media?.files?.images?.reduce((a, x) => (x.width > a.width ? x : a));
  return (
    <section className="hero strung block-hero">
      <div className={img ? 'wrap hero-in' : 'wrap hero-in hero-in--one'}>
        <div>
          {b.eyebrow && <p className="eyebrow eyebrow--gold">{text(b.eyebrow)}</p>}
          <H className="block-hero-title">
            <Emphasis text={text(b.heading)} />
          </H>
          {b.text && <p className="lead">{text(b.text)}</p>}
          <Buttons links={b.buttons} first="btn gold" />
        </div>
        {img && <img className="block-hero-img" src={img.url} alt={media?.title ?? ''} />}
      </div>
    </section>
  );
}

const DAY = 86_400_000;

// «Günün misrası» with lines the editors chose: every day the next one, the
// same for everybody.
function LineOfDay({ b, poems = [] }: { b: Block; poems?: BlockData['poems'] }) {
  const text = useText();
  const [start] = useState(() => Math.floor(Date.now() / DAY));
  const verses = (b.lines ?? []).flatMap((l) => {
    const p = poems.find((x) => x.id === l.poemId);
    return p ? [{ lines: [l.text], slug: p.slug, title: p.title, author: p.author }] : [];
  });
  return <VerseOfDay verses={verses} id={`blok-${b.id}`} title={text(b.heading)} start={start} />;
}

function Lineage({ b }: { b: Block }) {
  const { t } = useI18n();
  const q = useLineage();
  if (!q.data) return null;
  return (
    <Shell b={{ ...b, eyebrow: b.eyebrow ?? { az: t('home.lineage.eyebrow') }, heading: b.heading ?? { az: t('home.lineage.title') }, buttons: [{ label: { az: t('block.lineage.all') }, to: paths.lineage() }] }}>
      <LineageChain data={q.data} ashiqId={b.items?.[0]} />
    </Shell>
  );
}

function One({ b, data, main, first }: { b: Block; data: BlockData; main: ReactNode; first: boolean }) {
  const { t, lang } = useI18n();
  const text = useText();
  // Only the parts of the home page ask for its data.
  const home = useHome(b.type.startsWith('home-'));
  const week = home.data?.havaOfWeek;
  switch (b.type) {
    case 'main':
      return main;
    case 'home-hero':
      return <Hero hava={(data.items?.[0] as HavaCard | undefined) ?? week ?? home.data?.havas[0]} counts={home.data?.counts} title={text(b.heading)} lead={text(b.text)} buttons={b.buttons} />;
    case 'home-search':
      return <HomeSearch hava={week} />;
    case 'home-quick':
      return <QuickAccess counts={home.data?.counts} />;
    case 'home-week':
      return week ? (
        <div className="blk"><div className="wrap"><HavaOfWeek hava={week} /></div></div>
      ) : null;
    case 'home-ashiq':
      return home.data?.ashiqOfWeek ? <AshiqOfWeek week={home.data.ashiqOfWeek} id={`blok-${b.id}`} /> : null;
    case 'home-tunes':
      return home.data?.havas.length ? (
        <Shell b={{ ...b, eyebrow: b.eyebrow ?? { az: t('home.tunes.eyebrow') }, heading: b.heading ?? { az: t('home.tunes.title') }, buttons: [{ label: { az: t('home.havas.all') }, to: paths.havas() }] }}>
          <Tunes havas={home.data.havas} />
        </Shell>
      ) : null;
    case 'home-verse':
      return <VerseOfDay verses={home.data?.verses ?? []} id={`blok-${b.id}`} />;
    case 'saz':
      return <SazAnatomy />;
    case 'submit':
      return <SubmitCall />;
    case 'lineage':
      return <Lineage b={b} />;
    case 'map':
      return <MapSection id={`blok-${b.id}`} eyebrow={text(b.eyebrow)} title={text(b.heading)} text={text(b.text)} />;
    case 'hero':
      return <HeroBlock b={b} media={data.media?.[0]} first={first} />;
    case 'text': {
      const doc = b.rich?.[lang] ?? b.rich?.az;
      if (!doc) return null;
      return (
        <Shell b={b}>
          <RichDoc id={`blok-${b.id}`} doc={doc} sources={data.richSources ?? []} cards={data.richMedia ?? []} />
        </Shell>
      );
    }
    case 'gallery':
      if (!data.media?.length) return null;
      return (
        <Shell b={b}>
          <div className="block-gallery">
            {data.media.map((m) => <RichMedia key={m.id} media={m} size="" caption={m.title} />)}
          </div>
        </Shell>
      );
    case 'video':
      if (!data.media?.[0]) return null;
      return (
        <Shell b={b}>
          <div className="block-video">
            <RichMedia media={data.media[0]} size="wide" caption={text(b.text)} />
          </div>
        </Shell>
      );
    case 'quote':
      return (
        <section className={b.tinted ? 'blk blk--tinted line-day' : 'blk line-day'}>
          <div className="wrap">
            <blockquote>«{text(b.text)}»</blockquote>
            {b.author && <p className="muted">{text(b.author)}</p>}
            <Buttons links={b.buttons} />
          </div>
        </section>
      );
    case 'featured':
    case 'list':
    case 'news':
      if (!data.items?.length) return null;
      return (
        <Shell b={b}>
          <Cards kind={b.type === 'news' ? 'news' : (b.kind ?? '')} items={data.items} />
        </Shell>
      );
    case 'line':
      return <LineOfDay b={b} poems={data.poems} />;
    case 'cta':
      return (
        <section className="blk blk--flush" aria-labelledby={`blok-${b.id}`}>
          <div className="wrap">
            <div className="feature f1 feature--wide">
              <h2 id={`blok-${b.id}`}>{text(b.heading)}</h2>
              {b.text && <p>{text(b.text)}</p>}
              <Buttons links={b.buttons} first="btn gold" />
            </div>
          </div>
        </section>
      );
    case 'banner':
      return (
        <div className={`site-banner ${b.level ?? 'info'}`} role="region" aria-label={t('banner.label')}>
          <div className="wrap">
            <span>{text(b.text)}</span>
            {b.buttons?.[0] && <Link to={b.buttons[0].to}>{text(b.buttons[0].label)}<Icon of={ArrowRight} size={16} side="after" /></Link>}
          </div>
        </div>
      );
    default:
      return null; // a block of a newer server
  }
}

/** The blocks of a page in their order. */
export function Blocks({ page, main = null, home = false, own = false, wrap }: { page: PageView; main?: ReactNode; home?: boolean; /** The page has no heading but its hero. */ own?: boolean; wrap?: (b: Block, el: ReactNode) => ReactNode }) {
  const at = page.blocks.findIndex((b) => b.type === 'hero');
  return (
    <div className={home ? 'page home' : 'page blocks'}>
      {page.blocks.map((b, i) => {
        const el = <One key={b.id} b={b} data={page.data[b.id] ?? {}} main={main} first={own && i === at} />;
        return wrap ? wrap(b, el) : el;
      })}
    </div>
  );
}
