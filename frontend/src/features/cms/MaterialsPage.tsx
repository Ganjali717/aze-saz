import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type EditorsInfo, type ItemSummary, type Principal } from './api';
import { QueryError } from './QueryError';
import { ago, num, personName } from './hello';
import { filterQuery, isFiltered, LIST_KEYS, type ListKey } from './listParams';
import { Choices, Menu, type Choice } from './Menu';
import { FLOW, KINDS, type Kind } from './model';
import { useFieldLabel, useLabel } from './msg';
import { publicPath } from './seoPaths';
import { ExportMenu } from './ExportMenu';
import { ImportDialog } from './ImportDialog';
import { BulkBar } from './BulkBar';
import { ViewsMenu } from './ViewsMenu';
import type { Failure } from './useBulk';
import { Pagination, SkeletonRows } from './Pagination';
import { useListUrl, useSearchBox, type PageOf } from './paging';
import { Icon } from '../../components/ui/Icon';
import { ArrowDown, ArrowUp } from '../../components/ui/icons';

interface Page extends PageOf<ItemSummary> {
  counts?: Partial<Record<Kind, number>>;
}

// The tabs of mockup A03; the other types are behind «+N».
const TABS: readonly Kind[] = ['ashiq', 'hava', 'poem', 'publication', 'media', 'place', 'news'];
const MORE = KINDS.filter((k) => !TABS.includes(k));
const SOURCES = ['any', 'none', 'confirmed', 'checking', 'oral', 'disputed'] as const;

// «Materiallar» (mockup A03): type tabs with counts, search, filters and the
// list. The address holds the filter.
export function MaterialsPage({ user, tabs }: { user: Principal; tabs: ReactNode }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const url = useListUrl('material', LIST_KEYS);
  const f = url.values;
  const [importing, setImporting] = useState(false);
  const [more, setMore] = useState(false);
  const set = (k: ListKey, v: string) => { url.set({ [k]: v }); };
  const box = useSearchBox(f.q, (q) => { set('q', q); });
  const open = (q: string) => {
    box.drop();
    url.open(q);
  };

  const query = url.filter;
  // Chosen rows, by «kind/id». Another filter or page starts anew.
  const [chosen, setChosen] = useState<{ query: string; keys: ReadonlySet<string>; all?: boolean }>({ query: url.query, keys: new Set() });
  const [failed, setFailed] = useState<Failure[]>([]);
  if (chosen.query !== url.query) setChosen({ query: url.query, keys: new Set() });
  const choose = (keys: Iterable<string>) => { setChosen({ query: url.query, keys: new Set(keys) }); };
  const list = useQuery({
    queryKey: cmsKeys.items({ query: url.query }),
    queryFn: () => cms<Page>('GET', `/cms/items?${url.query}`),
    placeholderData: keepPreviousData,
  });
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  const items = list.data?.items ?? [];
  const picked = items.filter((x) => chosen.keys.has(keyOf(x)));
  const allPicked = items.length > 0 && picked.length === items.length;
  const counts = list.data?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const shown = f.kind ? (counts[f.kind as Kind] ?? 0) : total;

  const top = useRef<HTMLDivElement>(null);
  const settled = list.isSuccess && !list.isPlaceholderData;

  const name = (id: string, email: string) => (id === user.id ? t('cms.list.you') : personName(email));
  const tab = (kind: string, label: string, n: number) => (
    <button key={kind} type="button" className="cms-pill" aria-pressed={f.kind === kind} onClick={() => { set('kind', kind); }}>
      {label} {num(n)}
    </button>
  );
  const moreShown = more || MORE.some((k) => k === f.kind);
  const head = (label: string, sort?: 'title' | '') =>
    sort === undefined ? (
      <th scope="col">{label}</th>
    ) : (
      <th scope="col" aria-sort={f.sort === sort ? (sort ? 'ascending' : 'descending') : undefined}>
        <button type="button" onClick={() => { set('sort', sort); }}>
          {label}
          {f.sort === sort && <Icon of={sort ? ArrowUp : ArrowDown} size={16} side="after" />}
        </button>
      </th>
    );

  return (
    <>
      <div className="cms-page-head">
        <div>
          <p>{list.isSuccess ? t('cms.list.count').replace('{n}', num(shown)) : '\u00a0'}</p>
          <h1 className="cms-title">{t('cms.nav.material')}</h1>
        </div>
        <div className="cms-head-actions">
          <ExportMenu
            list="material"
            filter={query}
            total={list.isSuccess ? shown : undefined}
            only={chosen.all ? [] : picked.map(keyOf)}
            more={[
              { value: 'plain', label: t('cms.export.for'), run: () => { window.location.assign(`/api/v1/cms/export${query && `?${query}`}`); } },
              { value: 'import', label: t('cms.csv.import'), run: () => { setImporting(true); } },
            ]}
          />
          <Link className="cms-btn primary" to={`${paths.cms()}/yeni`}>
            {t('cms.newItem')}
          </Link>
        </div>
      </div>
      {tabs}
      <div className="cms-pills" role="group" aria-label={t('cms.filter.kind')}>
        {tab('', t('cms.filter.all'), total)}
        {TABS.map((k) => tab(k, t(`cms.kinds.${k}`), counts[k] ?? 0))}
        {moreShown && MORE.map((k) => tab(k, t(`cms.kinds.${k}`), counts[k] ?? 0))}
        {!moreShown && (
          <button type="button" className="cms-pill" aria-expanded="false" aria-label={t('cms.list.moreKinds').replace('{n}', String(MORE.length))} onClick={() => { setMore(true); }}>
            +{MORE.length}
          </button>
        )}
      </div>
      {/* The actions take the place of the filters, so the rows do not jump. */}
      <div className="cms-tools" role="search" hidden={picked.length > 0}>
        <input
          type="search"
          className="cms-find"
          value={box.text}
          maxLength={200}
          aria-label={t('cms.filter.search')}
          placeholder={t('cms.list.find')}
          onChange={(e) => { box.type(e.target.value); }}
        />
        <Filter label={t('cms.filter.workflow')} value={f.workflow} onChoose={(v) => { set('workflow', v); }} options={[...FLOW, 'archived' as const].map((w) => ({ value: w, label: t(`cms.wf.${w}`) }))} />
        <Filter
          label={t('cms.filter.assignee')}
          value={f.assignee}
          onChoose={(v) => { set('assignee', v); }}
          options={[
            { value: 'me', label: t('cms.list.mine') },
            { value: 'none', label: t('cms.list.nobody') },
            ...(people.data?.editors ?? []).filter((p) => p.id !== user.id).map((p) => ({ value: p.id, label: personName(p.email) })),
          ]}
        />
        <Filter label={t('cms.filter.source')} value={f.source} onChoose={(v) => { set('source', v); }} options={SOURCES.map((s) => ({ value: s, label: t(`cms.src.${s}`) }))} />
        {(people.data?.tags.length ?? 0) > 0 && (
          <Filter label={t('cms.filter.tag')} value={f.tag} onChoose={(v) => { set('tag', v); }} options={(people.data?.tags ?? []).map((x) => ({ value: x, label: x }))} />
        )}
        {/* Poems of which only the title is known: they are not on the site. */}
        {(f.kind === 'poem' || f.text) && (
          <button type="button" className="cms-pill" aria-pressed={f.text === 'none'} onClick={() => { set('text', f.text ? '' : 'none'); }}>
            {t('cms.filter.noText')}
          </button>
        )}
        <ViewsMenu query={query} onOpen={open} />
        {isFiltered(f) && (
          <button type="button" className="cms-btn plain" onClick={() => { open(filterQuery({ ...f, workflow: '', assignee: '', source: '', tag: '', text: '', q: '' })); }}>
            {t('cms.list.reset')}
          </button>
        )}
      </div>
      {picked.length > 0 && (
        <BulkBar
          user={user}
          items={picked}
          all={chosen.all ? { filter: query, total: shown } : undefined}
          more={allPicked && shown > items.length ? shown : undefined}
          onAll={() => { setChosen({ ...chosen, all: true }); }}
          people={people.data}
          onClear={() => { choose([]); }}
          onDone={(left) => {
            setFailed(left);
            choose(left.map(keyOf));
          }}
        />
      )}
      {failed.length > 0 && (
        <div className="cms-failed" role="alert">
          <b>{t('cms.bulk.failed').replace('{n}', String(failed.length))}</b>
          <ul>
            {failed.slice(0, 50).map((x) => (
              <li key={keyOf(x)}>
                <Link to={`${paths.cms()}/material/${x.kind}/${encodeURIComponent(x.id)}`}>{x.title}</Link> — {x.why}
              </li>
            ))}
          </ul>
          <button type="button" className="cms-btn plain" onClick={() => { setFailed([]); }}>
            {t('cms.bulk.close')}
          </button>
        </div>
      )}
      <QueryError error={list.error} />
      {list.isPending && <p role="status" className="sr-only">{t('page.loading')}</p>}
      {(items.length > 0 || list.isPending) && (
        <div ref={top} className={picked.length > 0 ? 'cms-list picking' : 'cms-list'} tabIndex={0} role="region" aria-label={t('cms.nav.material')} aria-busy={!settled}>
          <table aria-rowcount={shown + 1}>
            <thead>
              <tr>
                <th scope="col" className="check">
                  <input
                    type="checkbox"
                    aria-label={t('cms.bulk.all').replace('{n}', num(items.length))}
                    checked={allPicked}
                    ref={(el) => { if (el) el.indeterminate = picked.length > 0 && !allPicked; }}
                    onChange={() => { choose(allPicked ? [] : items.map(keyOf)); }}
                  />
                </th>
                {head(t('cms.col.material'), 'title')}
                {head(t('cms.filter.kind'))}
                {head(t('cms.filter.workflow'))}
                {head(t('cms.col.filled'))}
                {head(t('cms.filter.assignee'))}
                {head(t('cms.col.changed'), '')}
              </tr>
            </thead>
            <tbody>
              {list.isPending && <SkeletonRows cols={7} />}
              {items.map((it, i) => (
                <tr key={`${it.kind}/${it.id}`} aria-rowindex={((list.data?.page ?? 1) - 1) * (list.data?.pageSize ?? 0) + i + 2} className={chosen.keys.has(keyOf(it)) ? 'on' : undefined}>
                  <td className="check">
                    <input
                      type="checkbox"
                      aria-label={t('cms.bulk.pick').replace('{title}', it.title || it.slug)}
                      checked={chosen.keys.has(keyOf(it))}
                      onChange={(e) => {
                        const next = new Set(chosen.keys);
                        if (e.target.checked) next.add(keyOf(it));
                        else next.delete(keyOf(it));
                        choose(next);
                      }}
                    />
                  </td>
                  <td>
                    <Link to={`${paths.cms()}/material/${it.kind}/${encodeURIComponent(it.id)}`}>{it.title || it.slug}</Link>
                    <small>
                      <Second item={it} />
                    </small>
                  </td>
                  <td>{lbl(`cms.kind.${it.kind}`, it.kind)}</td>
                  <td>
                    <span className={`cms-status ${it.workflow}`}>{t(`cms.wf.${it.workflow}`)}</span>
                  </td>
                  <td>
                    <Filled item={it} />
                  </td>
                  <td>{it.assignee ? <span title={it.assignee.email}>{name(it.assignee.id, it.assignee.email)}</span> : '—'}</td>
                  <td>
                    <Ago iso={it.updatedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={url.page} size={url.size} total={list.data?.total} onPage={url.setPage} onSize={url.setSize} top={top} settled={settled} />
      {settled && list.data.total === 0 && <Nothing filtered={isFiltered(f)} />}
      {importing && <ImportDialog user={user} kind={f.kind} onClose={() => { setImporting(false); }} />}
    </>
  );
}

function Filter({ label, value, options, onChoose }: { label: string; value: string; options: readonly Choice[]; onChoose: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <Menu label={value ? `${label}: ${options.find((o) => o.value === value)?.label ?? value}` : label} active={value !== ''}>
      <Choices options={[{ value: '', label: t('cms.filter.all') }, ...options]} value={value} onChoose={onChoose} />
    </Menu>
  );
}

const keyOf = (x: { kind: string; id: string }) => `${x.kind}/${x.id}`;

function Nothing({ filtered }: { filtered: boolean }) {
  const { t } = useI18n();
  return (
    <div className="cms-nothing">
      <b>{t(filtered ? 'cms.empty' : 'cms.list.none')}</b>
      <p>{t(filtered ? 'cms.list.emptyHint' : 'cms.list.noneHint')}</p>
    </div>
  );
}

// The second line: «Ələsgər · qoşma», «audio · 2:14», «kənd» or the address.
function Second({ item }: { item: ItemSummary }) {
  const { t } = useI18n();
  const meta = useMeta();
  const d = item.detail;
  const parts: string[] = [];
  if (item.kind === 'poem') {
    if (d.author) parts.push(d.author);
    const genre = meta.data?.taxonomies.poem_genre?.find((x) => x.slug === d.genre)?.label.az;
    if (genre) parts.push(genre.toLocaleLowerCase('az'));
    if (item.missingRequired.includes('text')) parts.push(t('cms.list.noText'));
  } else if (item.kind === 'place') {
    const level = meta.data?.placeLevels.find((x) => x.value === d.level)?.label;
    if (level) parts.push(level.toLocaleLowerCase('az'));
  } else if (item.kind === 'media') {
    if (d.youtube) parts.push('YouTube');
    else if (d.mediaKind) parts.push((meta.data?.mediaKinds.find((x) => x.value === d.mediaKind)?.label ?? d.mediaKind).toLocaleLowerCase('az'));
    if (d.durationSec) parts.push(`${String(Math.floor(d.durationSec / 60))}:${String(d.durationSec % 60).padStart(2, '0')}`);
  }
  if (d.fileError) parts.push(t('cms.media.sendAgain'));
  if (parts.length === 0) parts.push(publicPath(item.kind, item.slug) ?? item.slug);
  if (item.isSample) parts.push(t('card.sample'));
  parts.push(...item.tags.map((x) => `#${x}`));
  return parts.join(' · ');
}

function Filled({ item }: { item: ItemSummary }) {
  const { t } = useI18n();
  const field = useFieldLabel();
  const part = (label: string, names: string[]) => (names.length ? `. ${label} ${names.map(field).join(', ')}` : '');
  const text = `${String(item.filled)}%${part(t('cms.list.required'), item.missingRequired)}${part(t('cms.list.recommended'), item.missingRecommended)}`;
  return (
    <span className="cms-filled" role="img" aria-label={text} title={text}>
      <span style={{ width: `${String(item.filled)}%` }} />
    </span>
  );
}

function Ago({ iso }: { iso: string }) {
  const a = ago(iso, new Date());
  return (
    <time dateTime={iso} title={a.full}>
      {a.text}
    </time>
  );
}
