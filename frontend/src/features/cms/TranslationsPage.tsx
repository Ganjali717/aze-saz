import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { glossary } from '../../i18n/glossary';
import { cms, cmsKeys } from './api';
import { errorText } from './errors';
import { ExportMenu } from './ExportMenu';
import { KINDS } from './model';
import { useLabel } from './msg';
import { Pagination, SkeletonRows } from './Pagination';
import { useListUrl, type PageOf } from './paging';

interface Row {
  kind: string;
  id: string;
  title: string;
  en: '' | 'checking' | 'ready';
  ru: '' | 'checking' | 'ready';
}
interface Page extends PageOf<Row> {
  counts: { total: number; en: number; ru: number };
}

const STATES = ['', 'none', 'checking', 'ready'] as const;

/** «Tərcümələr» (mockup A13): how much is ready, item by item. */
export function TranslationsPage() {
  const { t } = useI18n();
  const lbl = useLabel();
  const url = useListUrl('tercume', ['kind', 'state']);
  const { kind, state } = url.values;
  const top = useRef<HTMLDivElement>(null);
  const q = useQuery({
    queryKey: [...cmsKeys.translationList, url.query],
    queryFn: () => cms<Page>('GET', `/cms/translations?${url.query}`),
    placeholderData: keepPreviousData,
  });
  const counts = q.data?.counts;
  const rows = q.data?.items ?? [];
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
        <ExportMenu list="tercume" total={q.data?.total} filter={url.filter} />
        <label>
          {t('cms.tr.kind')}
          <select className="sel" value={kind} onChange={(e) => { url.set({ kind: e.target.value }); }}>
            <option value="">{t('cms.tr.all')}</option>
            {KINDS.filter((k) => k !== 'source').map((k) => (
              <option key={k} value={k}>{lbl(`cms.kind.${k}`, k)}</option>
            ))}
          </select>
        </label>
        <label>
          {t('cms.tr.state')}
          <select className="sel" value={state} onChange={(e) => { url.set({ state: e.target.value }); }}>
            {STATES.map((s) => (
              <option key={s} value={s}>{t(s === '' ? 'cms.tr.all' : s === 'none' ? 'cms.tr.missing' : `cms.tr.${s}`)}</option>
            ))}
          </select>
        </label>
      </div>
      {q.isError && <p className="note pom" role="alert">{errorText(q.error, t)}</p>}
      <div ref={top} className="cms-table-wrap cms-sticky" tabIndex={0} role="region" aria-label={t('cms.nav.tercume')} aria-busy={q.isPending || q.isPlaceholderData}>
        <table className="t">
          <thead>
            <tr>
              <th scope="col">{t('cms.tr.item')}</th>
              <th scope="col">EN</th>
              <th scope="col">RU</th>
            </tr>
          </thead>
          <tbody>
            {q.isPending && <SkeletonRows cols={3} />}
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
      <Pagination page={url.page} size={url.size} total={q.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={q.isSuccess && !q.isPlaceholderData} />
      {q.data?.total === 0 && <p className="muted">{t('cms.pick.none')}</p>}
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
