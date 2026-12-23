import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMeta } from '../../api/meta';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type EditorsInfo, type ItemSummary, type Principal } from './api';
import { QueryError } from './QueryError';
import { ago, num, personName } from './hello';
import { filterQuery, isFiltered, readFilter, type ListKey } from './listParams';
import { Choices, Menu, type Choice } from './Menu';
import { FLOW, KINDS, canEdit, type Kind } from './model';
import { useFieldLabel, useLabel } from './msg';
import { publicPath } from './seoPaths';
import { ImportDialog } from './ImportDialog';
import { BulkBar } from './BulkBar';
import { ViewsMenu } from './ViewsMenu';
import type { Failure } from './useBulk';
import { useWindowRows } from './useWindowRows';

interface Page {
  items: ItemSummary[];
  nextCursor: string | null;
  counts?: Partial<Record<Kind, number>>;
}

// The tabs of mockup A03; the other types are behind «+N».
const TABS: readonly Kind[] = ['ashiq', 'hava', 'poem', 'publication', 'media', 'place', 'news'];
const MORE = KINDS.filter((k) => !TABS.includes(k));
const ROW = 63;
const SOURCES = ['any', 'none', 'confirmed', 'checking', 'oral', 'disputed'] as const;

// «Materiallar» (mockup A03): type tabs with counts, search, filters and the
// list. The address holds the filter.
export function MaterialsPage({ user, tabs }: { user: Principal; tabs: ReactNode }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const f = readFilter(params);
  const [importing, setImporting] = useState(false);
  const [more, setMore] = useState(false);
  // Typed text goes to the address after a pause. When the address changes
  // by itself (Back, a reset), the box follows it.
  const [box, setBox] = useState({ text: f.q, seen: f.q, sent: f.q });
  if (box.seen !== f.q) setBox({ text: f.q === box.sent ? box.text : f.q, seen: f.q, sent: f.q });
  const typing = useRef(0);
  useEffect(() => () => { window.clearTimeout(typing.current); }, []);
  // The address as of now, not of the last render: the text typed a moment
  // ago must not undo a filter chosen since.
  const address = useRef(params);
  useEffect(() => { address.current = params; }, [params]);
  const set = (k: ListKey, v: string) => {
    const next = new URLSearchParams(address.current);
    if (v) next.set(k, v);
    else next.delete(k);
    address.current = next;
    setParams(next, { replace: true });
  };
  const open = (query: string) => {
    window.clearTimeout(typing.current);
    address.current = new URLSearchParams(query);
    setParams(address.current);
  };

  const query = filterQuery(f);
  // Chosen rows, by «kind/id». Another filter starts anew.
  const [chosen, setChosen] = useState<{ query: string; keys: ReadonlySet<string> }>({ query, keys: new Set() });
  const [failed, setFailed] = useState<Failure[]>([]);
  if (chosen.query !== query) setChosen({ query, keys: new Set() });
  const choose = (keys: Iterable<string>) => { setChosen({ query, keys: new Set(keys) }); };
  const list = useInfiniteQuery({
    queryKey: cmsKeys.items({ query }),
    initialPageParam: '',
    queryFn: ({ pageParam }) => cms<Page>('GET', `/cms/items?limit=100${query && `&${query}`}${pageParam && `&cursor=${pageParam}`}`),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const picked = items.filter((x) => chosen.keys.has(keyOf(x)));
  const allPicked = items.length > 0 && picked.length === items.length;
  const counts = list.data?.pages[0]?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const shown = f.kind ? (counts[f.kind as Kind] ?? 0) : total;

  const body = useRef<HTMLTableSectionElement>(null);
  const rows = useWindowRows(body, items.length, ROW);
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isError } = list;
  const nearEnd = rows.to >= items.length - 20;
  useEffect(() => {
    if (nearEnd && hasNextPage && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [nearEnd, hasNextPage, isFetchingNextPage, isError, fetchNextPage]);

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
          <span aria-hidden="true">{f.sort === sort ? (sort ? ' ↑' : ' ↓') : ''}</span>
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
        <Menu label={`⬇ ${t('cms.csv.title')}`}>
          <Choices
            options={[
              { value: 'export', label: t('cms.csv.export').replace('{n}', num(shown)) },
              { value: 'import', label: t('cms.csv.import') },
            ]}
            onChoose={(v) => {
              if (v === 'import') setImporting(true);
              else window.location.assign(`/api/v1/cms/export${query && `?${query}`}`);
            }}
          />
        </Menu>
        <Menu label={t('cms.newItem')} primary>
          <Choices options={KINDS.filter((k) => canEdit(user.role, k)).map((k) => ({ value: k, label: lbl(`cms.kind.${k}`, k) }))} value="" onChoose={(k) => void navigate(`${paths.cms()}/yeni/${k}`)} />
        </Menu>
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
          onChange={(e) => {
            const text = e.target.value;
            setBox((b) => ({ ...b, text }));
            window.clearTimeout(typing.current);
            typing.current = window.setTimeout(() => {
              setBox((b) => ({ ...b, sent: text.trim() }));
              set('q', text.trim());
            }, 250);
          }}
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
        <ViewsMenu query={query} onOpen={open} />
        {isFiltered(f) && (
          <button type="button" className="cms-btn plain" onClick={() => { open(filterQuery({ ...f, workflow: '', assignee: '', source: '', tag: '', q: '' })); }}>
            {t('cms.list.reset')}
          </button>
        )}
      </div>
      {picked.length > 0 && (
        <BulkBar
          user={user}
          items={picked}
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
      {list.isPending && <p role="status">{t('page.loading')}</p>}
      {items.length > 0 && (
        <div className="cms-list" tabIndex={0} role="region" aria-label={t('cms.nav.material')}>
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
            <tbody ref={body}>
              {rows.before > 0 && <tr aria-hidden="true" className="gap" style={{ height: rows.before }} />}
              {items.slice(rows.from, rows.to).map((it, i) => (
                <tr key={`${it.kind}/${it.id}`} aria-rowindex={rows.from + i + 2} className={chosen.keys.has(keyOf(it)) ? 'on' : undefined}>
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
              {rows.after > 0 && <tr aria-hidden="true" className="gap" style={{ height: rows.after }} />}
            </tbody>
          </table>
        </div>
      )}
      {list.isSuccess && items.length === 0 && <Nothing filtered={isFiltered(f)} />}
      {importing && <ImportDialog user={user} kind={f.kind} onClose={() => { setImporting(false); }} />}
      {isFetchingNextPage && <p role="status" className="muted">{t('page.loading')}</p>}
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
  } else if (item.kind === 'place') {
    const level = meta.data?.placeLevels.find((x) => x.value === d.level)?.label;
    if (level) parts.push(level.toLocaleLowerCase('az'));
  } else if (item.kind === 'media') {
    if (d.youtube) parts.push('YouTube');
    else if (d.mediaKind) parts.push((meta.data?.mediaKinds.find((x) => x.value === d.mediaKind)?.label ?? d.mediaKind).toLocaleLowerCase('az'));
    if (d.durationSec) parts.push(`${String(Math.floor(d.durationSec / 60))}:${String(d.durationSec % 60).padStart(2, '0')}`);
  }
  if (parts.length === 0) parts.push(publicPath(item.kind, item.slug) ?? item.slug);
  if (item.isSample) parts.push(t('card.sample'));
  parts.push(...item.tags.map((x) => `#${x}`));
  return parts.join(' · ');
}

function Filled({ item }: { item: ItemSummary }) {
  const { t } = useI18n();
  const field = useFieldLabel();
  const text = `${String(item.filled)}%${item.missing.length ? `. ${t('cms.list.missing')} ${item.missing.map(field).join(', ')}` : ''}`;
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
