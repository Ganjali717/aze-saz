import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { useMeta } from '../../api/meta';
import { queries } from '../../api/queries';
import type { SearchCategory, SearchHit } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks } from '../../components/ui/Badges';
import { useI18n } from '../../i18n/context';
import { SearchForm } from './SearchForm';
import { headerCategoryValues } from './categories';
import { Highlight } from './Highlight';
import { hitPath } from './hitPath';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';

// Categories the API can filter by (`type`); media and ders only appear in
// «Hamısı» (docs/api/openapi.yaml /search).
const FILTERABLE: readonly string[] = headerCategoryValues;
const ORDER: SearchCategory[] = ['ashiq', 'hava', 'sheir', 'kitab', 'meqale', 'muhit', 'yer', 'media', 'ders'];

function Hits({ items, query, kind }: { items: SearchHit[]; query: string; kind: string }) {
  return (
    <ul className="hits">
      {items.map((h) => (
        <li key={`${h.kind}-${h.slug}`}>
          <span className="hit-kind" aria-hidden="true">{kind}</span>
          <div>
            <h3>
              <Link to={hitPath(h.kind, h.slug)}>
                <Highlight text={h.title} query={query} />
              </Link>{' '}
              <Marks of={h} />
            </h3>
            {h.subtitle && (
              <p>
                <Highlight text={h.subtitle} query={query} />
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

// /axtaris?q=…&type=… — one search over the 7 TZ categories plus media and
// lessons, grouped, with per-category counts as facets.
export function SearchView() {
  const { t, tn } = useI18n();
  const meta = useMeta();
  const [search, setSearch] = useSearchParams();
  const q = (search.get('q') ?? '').trim();
  const rawType = search.get('type') ?? undefined;
  const type = rawType && FILTERABLE.includes(rawType) ? rawType : undefined;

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
  const counts = new Map((all.data?.groups ?? []).map((g) => [g.category, g.total]));
  const groups = (result.data?.groups ?? []).filter((g) => g.items.length > 0).sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
  const limited = result.error instanceof ApiError && result.error.status === 429;

  return (
    <>
      <div className="phead phead--search strung">
        <div className="wrap">
          <h1 className="sr-only">{t('search.pageTitle')}</h1>
          <SearchForm value={q} placeholder={t('search.placeholderLong')} onSearch={(v) => { go({ q: v, type }); }} />
          <p role="status">{q.length >= 2 && result.isSuccess ? `${tn(result.data.total, 'search.results')} · «${q}»` : t('search.lead')}</p>
        </div>
      </div>
      <div className="wrap catalog search-page">
        <div className="pills" role="group" aria-label={t('search.category')}>
          <button type="button" className="pill" aria-pressed={!type} onClick={() => { go({}); }}>
            {t('search.all')} {all.data && <span>{all.data.total}</span>}
          </button>
          {headerCategoryValues.map((c) => {
            const n = counts.get(c);
            return (
              <button key={c} type="button" className="pill" aria-pressed={type === c} disabled={type !== c && n === 0} onClick={() => { go({ type: c }); }}>
                {label(c)} {n !== undefined && <span>{n}</span>}
              </button>
            );
          })}
        </div>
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
        </div>
      ) : (
        <>
          {groups.map((g) => (
            <section key={g.category} className="hit-group" aria-labelledby={`sg-${g.category}`}>
              <h2 id={`sg-${g.category}`} className="sr-only">
                {label(g.category)}
              </h2>
              <Hits items={g.items} query={q} kind={label(g.category)} />
              {!type && FILTERABLE.includes(g.category) && g.total > g.items.length && (
                <Link className="link hit-more" to={paths.search({ q, type: g.category })}>
                  {t('search.showAll')} ({g.total})<Icon of={ArrowRight} size={16} side="after" />
                </Link>
              )}
            </section>
          ))}
        </>
      )}
        <p className="search-hint">
          {t('search.hint')} <Link to={paths.about('elaqe')}>{t('search.ask')}</Link>
        </p>
      </div>
    </>
  );
}
