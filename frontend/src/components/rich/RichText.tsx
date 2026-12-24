import { Fragment, lazy, Suspense, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { MediaCard, RichNode, RichView, Source } from '../../api/types';
import { useI18n } from '../../i18n/context';
import './rich.css';
import { Icon } from '../ui/Icon';
import { CornerUpLeft } from '../ui/icons';

const RichMedia = lazy(() => import('./RichMedia').then((m) => ({ default: m.RichMedia })));

const str = (v: unknown) => (typeof v === 'string' ? v : '');

interface Note {
  node: RichNode;
  text: string;
  source?: Source;
}

// Footnotes in the order of the text.
function notesOf(root: RichNode, sources: Source[]): Note[] {
  const out: Note[] = [];
  const walk = (n: RichNode) => {
    if (n.type === 'footnote') out.push({ node: n, text: str(n.attrs?.text), source: sources.find((s) => s.id === n.attrs?.sourceId) });
    n.content?.forEach(walk);
  };
  walk(root);
  return out;
}

// A long text of the editors: its formatted version when there is one, else
// the plain field. The server lets only known blocks through
// (cms/richtext.go) and each is drawn as a component: no HTML is inserted.
export function RichText({ of, field, plain }: { of: RichView; field: string; plain: string }) {
  const doc = of.rich?.[field];
  if (!doc) return <div className="prose">{plain}</div>;
  return <RichDoc id={field} doc={doc} sources={of.richSources ?? []} cards={of.richMedia ?? []} />;
}

export function RichDoc({ id, doc, sources, cards }: { id: string; doc: RichNode; sources: Source[]; cards: MediaCard[] }) {
  const { t } = useI18n();
  const notes = notesOf(doc, sources);

  const inline = (n: RichNode): ReactNode => {
    if (n.type === 'hardBreak') return <br />;
    if (n.type === 'footnote') {
      const num = String(notes.findIndex((x) => x.node === n) + 1);
      return (
        <sup id={`${id}-ref-${num}`}>
          <a href={`#${id}-fn-${num}`} aria-label={t('page.footnote').replace('{n}', num)}>
            [{num}]
          </a>
        </sup>
      );
    }
    let out: ReactNode = n.text;
    for (const m of n.marks ?? []) {
      const href = str(m.attrs?.href);
      if (m.type === 'bold') out = <strong>{out}</strong>;
      else if (m.type === 'italic') out = <em>{out}</em>;
      else if (m.type === 'link' && href.startsWith('/')) out = <Link to={href}>{out}</Link>;
      else if (m.type === 'link' && /^https?:\/\//.test(href)) out = <a href={href} target="_blank" rel="noopener noreferrer">{out}</a>;
    }
    return out;
  };

  const kids = (n: RichNode, draw: (x: RichNode) => ReactNode) => (n.content ?? []).map((x, i) => <Fragment key={i}>{draw(x)}</Fragment>);

  const block = (n: RichNode): ReactNode => {
    switch (n.type) {
      case 'paragraph':
        return n.content?.length ? <p>{kids(n, inline)}</p> : null;
      case 'heading':
        return n.attrs?.level === 3 ? <h4>{kids(n, inline)}</h4> : <h3>{kids(n, inline)}</h3>;
      case 'bulletList':
        return <ul>{kids(n, block)}</ul>;
      case 'orderedList':
        return <ol start={typeof n.attrs?.start === 'number' ? n.attrs.start : undefined}>{kids(n, block)}</ol>;
      case 'listItem':
        return <li>{kids(n, block)}</li>;
      case 'blockquote':
        return <blockquote>{kids(n, block)}</blockquote>;
      case 'stanza':
        return <p className="rich-stanza">{kids(n, inline)}</p>;
      case 'media': {
        const m = cards.find((x) => x.id === n.attrs?.id);
        // Not published (any more): the text goes on without it.
        if (!m) return null;
        return (
          <Suspense fallback={<div className="rich-media skeleton" aria-busy="true" />}>
            <RichMedia media={m} size={str(n.attrs?.size)} caption={str(n.attrs?.caption)} />
          </Suspense>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="rich">
      {kids(doc, block)}
      {notes.length > 0 && (
        <section className="footnotes" aria-label={t('profile.tab.sources')}>
          <ol>
            {notes.map((n, i) => (
              <li key={i} id={`${id}-fn-${String(i + 1)}`}>
                {n.source && (n.source.url ? <a href={n.source.url} target="_blank" rel="noopener noreferrer">{n.source.title}</a> : n.source.title)}
                {n.source && n.text && '. '}
                {n.text}{' '}
                <a href={`#${id}-ref-${String(i + 1)}`} aria-label={t('rich.back')}><Icon of={CornerUpLeft} size={16} /></a>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
