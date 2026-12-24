import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { ErrorBoundary } from '../../components/layout/ErrorBoundary';
import { I18nProvider } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/context';
import type { Lang } from '../../i18n/translate';
import { HeadOff } from '../../lib/headOff';

const VIEWS = { phone: 390, desktop: 1280 } as const;
export type View = keyof typeof VIEWS;

function copyStyles(to: Document) {
  to.head.querySelectorAll('link, style').forEach((x) => { x.remove(); });
  document.head.querySelectorAll('link[rel=stylesheet], style').forEach((x) => { to.head.append(to.importNode(x, true)); });
}

/** Pages of the site in a frame of their own size, with the site's own
 * components and the data given in `client`. A draft gets no address that
 * anybody could open. */
export function PreviewFrame({ client, at, lang, vars, start = 'phone', children }: {
  client: QueryClient;
  /** The address the page believes to be at. */
  at: string;
  lang: Lang;
  /** Custom properties of a theme that is not published. */
  vars?: Record<string, string>;
  start?: View;
  /** null: not ready yet. */
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [view, setView] = useState<View>(start);
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // Each document the frame loads gets a root of its own: the browser may
  // load it again when the frame is moved.
  const [page, setPage] = useState<{ root: Root; doc: Document } | null>(null);
  const [size, setSize] = useState({ width: 300, height: 600 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new ResizeObserver(() => { setSize({ width: el.clientWidth, height: el.clientHeight }); });
    o.observe(el);
    return () => { o.disconnect(); };
  }, []);

  const loaded = () => {
    const d = frame.current?.contentDocument;
    // The empty page a frame starts with can report its loading too; what is
    // put there disappears with it.
    if (d?.URL !== 'about:srcdoc') return;
    copyStyles(d);
    // Links and players are for looking at only.
    d.body.inert = true;
    const el = d.createElement('div');
    d.body.append(el);
    setPage({ root: createRoot(el), doc: d });
  };
  // Styles of page chunks arrive with the pages.
  useEffect(() => {
    if (!page) return;
    const o = new MutationObserver(() => { copyStyles(page.doc); });
    o.observe(document.head, { childList: true });
    // Not during this very render: React refuses a nested unmount.
    return () => { o.disconnect(); setTimeout(() => { page.root.unmount(); }); };
  }, [page]);

  // Set one by one: the policy of the page allows no inline style sheet.
  useEffect(() => {
    if (!page) return;
    const { style } = page.doc.documentElement;
    for (const name of [...style]) style.removeProperty(name);
    for (const [k, v] of Object.entries(vars ?? {})) style.setProperty(k, v);
  }, [page, vars]);

  useEffect(() => {
    if (!page || children === null) return;
    page.root.render(
      <HeadOff.Provider value>
        <QueryClientProvider client={client}>
          <I18nProvider initial={lang}>
            <MemoryRouter initialEntries={[at]} key={at}>
              <ErrorBoundary>
                <Suspense fallback={<div className="page profile-skeleton skeleton" />}>{children}</Suspense>
              </ErrorBoundary>
            </MemoryRouter>
          </I18nProvider>
        </QueryClientProvider>
      </HeadOff.Provider>,
    );
  }, [page, client, at, lang, children]);

  const scale = size.width / VIEWS[view];
  return (
    <>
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
    </>
  );
}
