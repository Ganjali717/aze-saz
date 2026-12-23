import { QueryClient, QueryClientProvider, useQuery, keepPreviousData } from '@tanstack/react-query';
import { Suspense, useDeferredValue, useEffect, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useRoutes } from 'react-router-dom';
import { queries } from '../../api/queries';
import { routes } from '../../app/routes';
import { ErrorBoundary } from '../../components/layout/ErrorBoundary';
import { I18nProvider } from '../../i18n/I18nProvider';
import type { Lang } from '../../i18n/translate';
import { useI18n } from '../../i18n/context';
import { HeadOff } from '../../lib/headOff';
import { TextPage } from '../about/TextPage';
import type { Picture } from '../../api/types';
import { cms, type ItemDoc } from './api';
import type { ItemImage } from './ImageField';
import { thumbURL } from './thumb';
import { publicPath } from './seoPaths';

const VIEWS = { phone: 390, desktop: 1280 } as const;

const KEYS: Partial<Record<string, (slug: string) => readonly unknown[]>> = {
  ashiq: (s) => queries.ashiq(s).queryKey,
  hava: (s) => queries.hava(s).queryKey,
  poem: (s) => queries.poem(s).queryKey,
  publication: (s) => queries.publication(s).queryKey,
  media: (s) => queries.media(s).queryKey,
  place: (s) => queries.place(s).queryKey,
  archive: (s) => queries.archive(s).queryKey,
  lesson: (s) => queries.lesson(s).queryKey,
  news: (s) => queries.news(s).queryKey,
  page: (s) => queries.page(s).queryKey,
  instrument: (s) => queries.instrument(s).queryKey,
};

// The public pages without the site's header and footer.
const pages = routes[1]?.children ?? [];
function Page({ kind, slug }: { kind: string; slug: string }) {
  const page = useRoutes(pages);
  return kind === 'page' ? <div className="page"><div className="wrap"><TextPage slug={slug} /></div></div> : page;
}

// The chosen picture, also while it is not published yet.
function picture(v: unknown): Picture | undefined {
  if (v === null || typeof v !== 'object') return undefined;
  const x = v as ItemImage;
  return { srcs: [{ url: thumbURL(x.mediaId, 960), mime: '', width: 960 }], alt: x.alt, caption: x.caption, focus: x.focus, crop: x.crop, author: null, license: null, licenseUrl: null, sourceUrl: null };
}

function copyStyles(to: Document) {
  to.head.querySelectorAll('link, style').forEach((x) => { x.remove(); });
  document.head.querySelectorAll('link[rel=stylesheet], style').forEach((x) => { to.head.append(to.importNode(x, true)); });
}

// The public page of the item as it is typed (mockup V2Redaktor). It is the
// site's own page in a frame of its own size, drawn from the editor's data:
// a draft gets no address anybody could open.
export default function LivePreview({ doc, fields, lang }: { doc: ItemDoc; fields: Record<string, unknown>; lang: Lang }) {
  const { t } = useI18n();
  const [view, setView] = useState<keyof typeof VIEWS>('phone');
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<Root | null>(null);
  const [size, setSize] = useState({ width: 300, height: 600 });
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } }));
  const typed = useDeferredValue(fields);
  const slug = typeof doc.fields.slug === 'string' ? doc.fields.slug : '';

  // What the server adds to the page: links, counters, media. Read anew
  // after every save.
  const saved = useQuery({
    queryKey: ['cms', 'preview', doc.kind, doc.id, doc.rev],
    queryFn: () => cms<Record<string, unknown>>('GET', `/cms/items/${doc.kind}/${encodeURIComponent(doc.id)}/preview`),
    placeholderData: keepPreviousData,
    retry: false,
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => { setSize({ width: el.clientWidth, height: el.clientHeight }); });
    o.observe(el);
    return () => { o.disconnect(); };
  }, []);

  const loaded = () => {
    const d = frame.current?.contentDocument;
    if (!d || root) return;
    copyStyles(d);
    // Links and players are for looking at only.
    d.body.inert = true;
    const at = d.createElement('div');
    d.body.append(at);
    setRoot(createRoot(at));
  };
  // Styles of page chunks arrive with the pages.
  useEffect(() => {
    if (!root) return;
    const o = new MutationObserver(() => { if (frame.current?.contentDocument) copyStyles(frame.current.contentDocument); });
    o.observe(document.head, { childList: true });
    // Not during this very render: React refuses a nested unmount.
    return () => { o.disconnect(); setTimeout(() => { root.unmount(); }); };
  }, [root]);

  useEffect(() => {
    if (!root || !saved.data) return;
    const key = KEYS[doc.kind]?.(slug);
    if (key) client.setQueryData(key, { ...saved.data, ...typed, image: picture(typed.image), slug, updatedAt: saved.data.updatedAt });
    root.render(
      <HeadOff.Provider value>
        <QueryClientProvider client={client}>
          <I18nProvider initial={lang}>
            <MemoryRouter initialEntries={[publicPath(doc.kind, slug) ?? '/']} key={slug}>
              <ErrorBoundary>
                <Suspense fallback={<div className="page profile-skeleton skeleton" />}>
                  <Page kind={doc.kind} slug={slug} />
                </Suspense>
              </ErrorBoundary>
            </MemoryRouter>
          </I18nProvider>
        </QueryClientProvider>
      </HeadOff.Provider>,
    );
  }, [root, client, saved.data, typed, doc.kind, slug, lang]);

  const page = publicPath(doc.kind, slug);
  const scale = size.width / VIEWS[view];
  return (
    <aside className="cms-preview" aria-label={t('cms.preview.title')}>
      <div className="cms-preview-head">
        <b>{t('cms.preview.title')}</b>
        <span role="group" aria-label={t('cms.preview.size')}>
          {(['desktop', 'phone'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); }}>
              {t(`cms.preview.${v}`)}
            </button>
          ))}
        </span>
      </div>
      <div className={`cms-preview-box ${view}`}>
        <div ref={box}>
          <iframe
            ref={frame}
            title={t('cms.preview.title')}
            tabIndex={-1}
            srcDoc='<!doctype html><html lang="az"><head></head><body></body></html>'
            onLoad={loaded}
            style={{ width: VIEWS[view], height: size.height / scale, transform: `scale(${String(scale)})` }}
          />
        </div>
      </div>
      {saved.isError && <p className="cms-save bad" role="status">{t('cms.preview.failed')}</p>}
      {doc.workflow === 'published' && page && (
        <a className="cms-btn" href={page} target="_blank" rel="noopener">
          {t('cms.preview.open')} ↗
        </a>
      )}
      <p className="muted">{t('cms.preview.note')}</p>
    </aside>
  );
}
