import { useQuery } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useMeta } from '../../api/meta';
import { queries } from '../../api/queries';
import type { SearchCategory, SearchHit } from '../../api/types';
import { paths } from '../../app/paths';
import { SampleBadge } from '../../components/ui/Badges';
import { useI18n } from '../../i18n/context';
import { headerCategoryValues } from './categories';
import { Highlight } from './Highlight';
import { hitPath } from './hitPath';

// Categories the API can filter by (`type`); media and ders only appear in
// «Hamısı» (docs/api/openapi.yaml /search).
const FILTERABLE: readonly string[] = headerCategoryValues;
const ORDER: SearchCategory[] = ['ashiq', 'hava', 'sheir', 'kitab', 'meqale', 'muhit', 'yer', 'media', 'ders'];

function Hits({ items, query }: { items: SearchHit[]; query: string }) {
  return (
    <ul className="hits">
      {items.map((h) => (
        <li key={`${h.kind}-${h.slug}`}>
          <Link to={hitPath(h.kind, h.slug)}>
            <b>
              <Highlight text={h.title} query={query} />
            </b>
            {h.subtitle && (
              <span className="muted">
                {' · '}
                <Highlight text={h.subtitle} query={query} />
              </span>
            )}
          </Link>
          {h.isSample && <SampleBadge />}
        </li>
      ))}
    </ul>
  );
}

// /axtaris?q=…&type=… — one search over the 7 TZ categories plus media and
// lessons, grouped, with per-category counts as facets.
export function SearchView() {
  const { t } = useI18n();
  const meta = useMeta();
  const inputId = useId();
  const [search, setSearch] = useSearchParams();
  const q = (search.get('q') ?? '').trim();
  const rawType = search.get('type') ?? undefined;
  const type = rawType && FILTERABLE.includes(rawType) ? rawType : undefined;
  const [text, setText] = useState(q);
  const [synced, setSynced] = useState(q);
  // The URL changed (header search, back button): show its query.
  if (q !== synced) {
    setSynced(q);
    setText(q);
  }

  const all = useQuery(queries.search(q, undefined));
  const one = useQuery({ ...queries.search(q, type), enabled: Boolean(type) && q.length >= 2 });
  const result = type ? one : all;
  const label = (c: string) => meta.data?.searchCategories.find((o) => o.value === c)?.label ?? c;

  const go = (next: { q?: string; type?: string }) => {
    const p = new URLSearchParams();
    const nq = next.q ?? q;
    if (nq) p.set('q', nq);
    if (next.type) p.set('type', next.type);
    setSearch(p);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    go({ q: text.trim(), type });
  };

  const counts = new Map((all.data?.groups ?? []).map((g) => [g.category, g.total]));
  const groups = (result.data?.groups ?? []).filter((g) => g.items.length > 0).sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
  const limited = result.error instanceof ApiError && result.error.status === 429;

  return (
    <div className="wrap catalog search-page">
      <form className="toolbar" role="search" onSubmit={submit}>
        <div className="list-search">
          <label htmlFor={inputId} className="sr-only">
            {t('search.label')}
          </label>
          <input
            id={inputId}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            placeholder={t('search.pagePlaceholder')}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
            }}
          />
        </div>
        <button type="submit" className="btn">
          {t('search.submit')}
        </button>
      </form>

      <div className="chips" role="group" aria-label={t('search.category')}>
        <button type="button" className={type ? 'chip' : 'chip on'} aria-pressed={!type} onClick={() => { go({}); }}>
          {t('search.all')} {all.data && <span className="chip-count">{all.data.total}</span>}
        </button>
        {headerCategoryValues.map((c) => {
          const n = counts.get(c);
          return (
            <button
              key={c}
              type="button"
              className={type === c ? 'chip on' : 'chip'}
              aria-pressed={type === c}
              disabled={type !== c && n === 0}
              onClick={() => { go({ type: c }); }}
            >
              {label(c)} {n !== undefined && <span className="chip-count">{n}</span>}
            </button>
          );
        })}
      </div>

      <p className="search-note muted">{t('home.search.note')}</p>

      {q.length < 2 ? (
        <div className="empty" role="status">
          <p>{t('search.tooShort')}</p>
        </div>
      ) : limited ? (
        <div className="notice" role="alert">
          {t('search.rateLimited')}
        </div>
      ) : result.isError ? (
        <div className="notice" role="alert">
          {t('list.error')}{' '}
          <button type="button" className="link" onClick={() => void result.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      ) : result.isPending ? (
        <div className="sub-skeleton skeleton" aria-busy="true" />
      ) : groups.length === 0 ? (
        <div className="empty" role="status">
          <p>{t('search.empty').replace('{q}', q)}</p>
          <p>{t('search.emptyHint')}</p>
        </div>
      ) : (
        <>
          <p className="results-meta" role="status">
            {t('list.total')}: {result.data.total}
          </p>
          {groups.map((g) => (
            <section key={g.category} className="hit-group" aria-labelledby={`sg-${g.category}`}>
              <div className="sec-head sec-head--tight">
                <h2 id={`sg-${g.category}`}>
                  {label(g.category)} <span className="tab-count">{g.total}</span>
                </h2>
                {!type && FILTERABLE.includes(g.category) && g.total > g.items.length && (
                  <Link className="link" to={paths.search({ q, type: g.category })}>
                    {t('search.showAll')} ({g.total}) →
                  </Link>
                )}
              </div>
              <Hits items={g.items} query={q} />
            </section>
          ))}
        </>
      )}
    </div>
  );
}
