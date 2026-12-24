import { useQuery } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { queries } from '../../api/queries';
import type { HavaCard, SearchHit } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { Highlight } from '../search/Highlight';
import { hitPath } from '../search/hitPath';

// Quick-search words come from real data (hava of the week, reference
// labels from /meta), never from invented names.
function quickTerms(hava: HavaCard | null | undefined, meta: ReturnType<typeof useMeta>['data']): string[] {
  const label = (list: { value: string; label: string }[] | undefined, v: string) => list?.find((o) => o.value === v)?.label;
  const tax = (name: 'poem_genre' | 'pub_type' | 'media_type', slug: string) => meta?.taxonomies[name]?.find((x) => x.slug === slug)?.label.az;
  return [hava?.name, tax('poem_genre', 'qosma'), label(meta?.ashiqRoles, 'ustad'), tax('media_type', 'musahibe'), tax('pub_type', 'monoqrafiya')].filter((x): x is string => Boolean(x));
}

const PAUSE = 250;

/** The search under the hero with its answers at once (mockup V2Home). */
export function HomeSearch({ hava }: { hava: HavaCard | null | undefined }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const meta = useMeta();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => { setQ(text.trim()); }, PAUSE);
    return () => { window.clearTimeout(timer); };
  }, [text]);
  const on = q.length >= 2;
  const res = useQuery({ ...queries.search(q, undefined), enabled: on, placeholderData: (old) => old });
  const hits = on ? (res.data?.groups ?? []).flatMap((g) => g.items) : [];
  const verses = hits.filter((h) => h.kind === 'poem').slice(0, 3);
  const rest = hits.filter((h) => h.kind !== 'poem').slice(0, 4);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) void navigate(paths.search({ q: text.trim() }));
  };
  const line = (h: SearchHit) => (
    <li key={`${h.kind}/${h.slug}`}>
      <Link to={hitPath(h.kind, h.slug)}>
        <Highlight text={h.title} query={q} />
      </Link>
      {h.subtitle && <small><Highlight text={h.subtitle} query={q} /></small>}
    </li>
  );
  return (
    <div className="wrap gsearch">
      <form className="gsearch-box" role="search" onSubmit={submit}>
        <label>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" />
            <path d="M20 20l-4.2-4.2" />
          </svg>
          <span className="sr-only">{t('search.label')}</span>
          <input type="search" autoComplete="off" enterKeyHint="search" placeholder={t('search.placeholderLong')} value={text} onChange={(e) => { setText(e.target.value); }} />
          <button type="submit">{t('search.submit')}</button>
        </label>
        <div className="gsearch-cols" aria-live="polite">
          {verses.length > 0 && (
            <div>
              <p>{t('home.search.verses')}</p>
              <ul className="serif">{verses.map(line)}</ul>
            </div>
          )}
          {rest.length > 0 && (
            <div>
              <p>{t('home.search.rest')}</p>
              <ul>{rest.map(line)}</ul>
            </div>
          )}
          {on && res.data && hits.length === 0 && <p className="gsearch-none">{t('search.empty').replace('{q}', q)}</p>}
          <div>
            <p>{t('home.search.quick')}</p>
            <ul className={on ? undefined : 'gsearch-words'}>
              {on ? (
                <>
                  <li><Link className="go" to={paths.search({ q })}>{t('home.search.all').replace('{n}', String(res.data?.total ?? 0))} →</Link></li>
                  <li><Link className="go" to={paths.search({ q, type: 'sheir' })}>{t('home.search.poems')}</Link></li>
                </>
              ) : (
                quickTerms(hava, meta.data).map((w) => (
                  <li key={w}><Link to={paths.search({ q: w })}>{w}</Link></li>
                ))
              )}
            </ul>
          </div>
        </div>
      </form>
    </div>
  );
}
