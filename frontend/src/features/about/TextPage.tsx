import { PagePicture } from '../../components/ui/Picture';
import { RichText } from '../../components/rich/RichText';
import { useQuery } from '@tanstack/react-query';
import type { Page, PageFact } from '../../api/types';
import { queries } from '../../api/queries';
import { Marks } from '../../components/ui/Badges';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { isNotFound } from '../../lib/apiErrors';
import { sourceLabel } from './sourceLabel';
import { Pending } from '../../components/ui/Pending';

// Numbers the sources of a page in order of first use, so every fact can
// point at its footnotes.
function footnotes(facts: PageFact[]): string[] {
  const out: string[] = [];
  for (const f of facts) for (const s of f.sources) if (!out.includes(s)) out.push(s);
  return out;
}

// Groups consecutive facts by topic, keeping the page's order.
function byTopic(facts: PageFact[]): { topic: string | null; facts: PageFact[] }[] {
  const groups: { topic: string | null; facts: PageFact[] }[] = [];
  for (const f of facts) {
    const last = groups[groups.length - 1];
    if (last && last.topic === f.topic) last.facts.push(f);
    else groups.push({ topic: f.topic, facts: [f] });
  }
  return groups;
}

function Facts({ page }: { page: Page }) {
  const { t } = useI18n();
  const notes = footnotes(page.facts);
  const fn = (src: string) => notes.indexOf(src) + 1;
  return (
    <>
      {byTopic(page.facts).map((g, gi) => (
        <section key={`${String(gi)}-${g.topic ?? ''}`} className="facts-group" aria-label={g.topic ?? page.title}>
          {g.topic && <h3 className="facts-topic">{g.topic}</h3>}
          <ul className="facts-list">
            {g.facts.map((f, i) => (
              <li key={`${String(i)}-${f.text.slice(0, 24)}`}>
                {f.text}
                {f.sources.map((s) => (
                  <sup key={s}>
                    <a href={`#${page.slug}-fn-${String(fn(s))}`} aria-label={t('page.footnote').replace('{n}', String(fn(s)))}>
                      [{fn(s)}]
                    </a>
                  </sup>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {page.lists.map((l) => (
        <details key={l.key} className="page-list">
          <summary>
            {l.title || t(`goyce.list.${l.key}` as MessageKey)} <span className="muted">({l.items.length})</span>
          </summary>
          <ul className="page-list-items">
            {l.items.map((x, i) => (
              // Historical lists may name a village twice.
              <li key={`${String(i)}-${x}`}>{x}</li>
            ))}
          </ul>
          {l.source && (
            <p className="muted small">
              {t('page.listSource')} {l.source}
            </p>
          )}
        </details>
      ))}
      {notes.length > 0 && (
        <section className="footnotes" aria-labelledby={`${page.slug}-fn`}>
          <h3 id={`${page.slug}-fn`}>{t('profile.tab.sources')}</h3>
          <ol>
            {notes.map((s, i) => (
              <li key={s} id={`${page.slug}-fn-${String(i + 1)}`}>
                {/^https?:\/\//.test(s) ? (
                  <a href={s} target="_blank" rel="noopener noreferrer">
                    {sourceLabel(s)}
                  </a>
                ) : (
                  s
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

// Body of an editorial text page (Göyçə, Haqqında). The heading comes from
// the page's own record; sourced facts and named lists follow the text.
// Empty text says it is being prepared. `noLead`: the head of the page has
// a lead of its own; `quietTitle`: the head already says this title.
export function TextPage({ slug, title, noLead, quietTitle }: { slug: string; title?: string; noLead?: boolean; quietTitle?: boolean }) {
  const { t } = useI18n();
  const q = useQuery(queries.page(slug));
  if (q.isPending) return <div className="sub-skeleton skeleton" aria-busy="true" />;
  // No page record yet (texts wait for the editors): the heading from the
  // menu and an empty state, never a «Nümunə» stand-in (EM 23.12).
  if (q.isError || !q.data)
    return !q.error || isNotFound(q.error) ? (
      <div className="text-page">
        {title && <h2>{title}</h2>}
        <Pending>{t('page.textPending')}</Pending>
      </div>
    ) : (
      <ErrorBlock onRetry={() => void q.refetch()} />
    );
  const p = q.data;
  const lead = noLead ? null : p.lead;
  const hasData = p.facts.length > 0 || p.lists.length > 0;
  return (
    <div className="text-page">
      <h2 className={quietTitle ? 'sr-only' : undefined}>
        {p.title} <Marks of={p} />
      </h2>
      <PagePicture of={p.image} />
      {lead && <p className="lead-text">{lead}</p>}
      {p.body ? <RichText of={p} field="body" plain={p.body} /> : !lead && !hasData && <Pending>{t('page.textPending')}</Pending>}
      {hasData && <Facts page={p} />}
    </div>
  );
}
