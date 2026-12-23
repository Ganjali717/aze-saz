import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { glossary } from '../../i18n/glossary';
import { cms, cmsKeys } from './api';
import { errorText } from './errors';
import { KINDS } from './model';
import { useLabel } from './msg';

interface Row {
  kind: string;
  id: string;
  title: string;
  en: '' | 'checking' | 'ready';
  ru: '' | 'checking' | 'ready';
}
interface Page {
  items: Row[];
  counts: { total: number; en: number; ru: number };
}

const STATES = ['', 'none', 'checking', 'ready'] as const;

/** «Tərcümələr» (mockup A13): how much is ready, item by item. */
export function TranslationsPage() {
  const { t } = useI18n();
  const lbl = useLabel();
  const [kind, setKind] = useState('');
  const [state, setState] = useState<(typeof STATES)[number]>('');
  const q = useInfiniteQuery({
    queryKey: [...cmsKeys.translationList, kind, state],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => cms<Page>('GET', `/cms/translations?kind=${kind}&state=${state}&offset=${String(pageParam)}`),
    getNextPageParam: (last, all) => (last.items.length === 50 ? all.length * 50 : undefined),
  });
  const counts = q.data?.pages[0]?.counts;
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  const percent = (n: number) => (counts?.total ? Math.floor((n * 100) / counts.total) : 0);
  const cell = (r: Row, lang: 'en' | 'ru') => (
    <Link className={`cms-tr-cell ${r[lang] || 'none'}`} to={`${paths.cms()}/material/${r.kind}/${encodeURIComponent(r.id)}?dil=${lang}`}>
      {t(r[lang] ? `cms.tr.${r[lang]}` : 'cms.tr.missing')}
      <span className="sr-only">: {r.title}</span>
    </Link>
  );
  return (
    <div className="cms-translations">
      {counts && (
        <ul className="cms-tr-bars">
          {([['Azərbaycan (əsas)', 100], ['English', percent(counts.en)], ['Русский', percent(counts.ru)]] as const).map(([name, n]) => (
            <li key={name}>
              <span>
                {name} <b>{n}%</b>
              </span>
              <span className="cms-filled" aria-hidden="true">
                <span style={{ width: `${String(n)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="cms-tr-filter form">
        <label>
          {t('cms.tr.kind')}
          <select className="sel" value={kind} onChange={(e) => { setKind(e.target.value); }}>
            <option value="">{t('cms.tr.all')}</option>
            {KINDS.filter((k) => k !== 'source').map((k) => (
              <option key={k} value={k}>{lbl(`cms.kind.${k}`, k)}</option>
            ))}
          </select>
        </label>
        <label>
          {t('cms.tr.state')}
          <select className="sel" value={state} onChange={(e) => { setState(e.target.value as typeof state); }}>
            {STATES.map((s) => (
              <option key={s} value={s}>{t(s === '' ? 'cms.tr.all' : s === 'none' ? 'cms.tr.missing' : `cms.tr.${s}`)}</option>
            ))}
          </select>
        </label>
      </div>
      {q.isError && <p className="note pom" role="alert">{errorText(q.error, t)}</p>}
      <div className="cms-table-wrap" tabIndex={0} role="region" aria-label={t('cms.nav.tercume')}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">{t('cms.tr.item')}</th>
              <th scope="col">EN</th>
              <th scope="col">RU</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.kind}/${r.id}`}>
                <th scope="row">
                  {r.title || r.id} <small className="muted">{lbl(`cms.kind.${r.kind}`, r.kind)}</small>
                </th>
                <td>{cell(r, 'en')}</td>
                <td>{cell(r, 'ru')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.isSuccess && rows.length === 0 && <p className="muted">{t('cms.pick.none')}</p>}
      {q.hasNextPage && (
        <button type="button" className="cms-btn" onClick={() => void q.fetchNextPage()}>
          {t('cms.more')}
        </button>
      )}
      <section className="panel">
        <h2>{t('cms.tr.glossary')}</h2>
        <p className="muted">{t('cms.tr.glossaryNote')}</p>
        <div className="cms-table-wrap" tabIndex={0} role="region" aria-label={t('cms.tr.glossary')}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">AZ</th>
              <th scope="col">EN</th>
              <th scope="col">RU</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(glossary).map(([k, g]) => (
              <tr key={k}>
                <th scope="row">{g.az.one}</th>
                <td lang="en">{g.en.first ?? g.en.one}</td>
                <td lang="ru">{g.ru.one}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </section>
    </div>
  );
}
