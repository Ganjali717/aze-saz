import { QueryClient, useQuery, keepPreviousData } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useRoutes } from 'react-router-dom';
import { queries } from '../../api/queries';
import { routes } from '../../app/routes';
import type { Lang } from '../../i18n/translate';
import { useI18n } from '../../i18n/context';
import { TextPage } from '../about/TextPage';
import type { Picture } from '../../api/types';
import { cms, type ItemDoc } from './api';
import type { ItemImage } from './ImageField';
import { thumbURL } from './thumb';
import { PreviewFrame } from './PreviewFrame';
import { publicPath } from './seoPaths';
import { Icon } from '../../components/ui/Icon';
import { ArrowUpRight } from '../../components/ui/icons';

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

// The public page of the item as it is typed (mockup V2Redaktor). It is the
// site's own page in a frame of its own size, drawn from the editor's data:
// a draft gets no address anybody could open.
export default function LivePreview({ doc, fields, lang }: { doc: ItemDoc; fields: Record<string, unknown>; lang: Lang }) {
  const { t } = useI18n();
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

  // Seeded for the page before it is drawn.
  const ready = useMemo(() => {
    if (!saved.data) return null;
    const key = KEYS[doc.kind]?.(slug);
    if (key) client.setQueryData(key, { ...saved.data, ...typed, image: picture(typed.image), slug, updatedAt: saved.data.updatedAt });
    return <Page kind={doc.kind} slug={slug} />;
  }, [client, saved.data, typed, doc.kind, slug]);

  const page = publicPath(doc.kind, slug);
  return (
    <aside className="cms-preview" aria-label={t('cms.preview.title')}>
      <PreviewFrame client={client} at={publicPath(doc.kind, slug) ?? '/'} lang={lang}>
        {ready}
      </PreviewFrame>
      {saved.isError && <p className="cms-save bad" role="status">{t('cms.preview.failed')}</p>}
      {doc.workflow === 'published' && page && (
        <a className="cms-btn" href={page} target="_blank" rel="noopener">
          {t('cms.preview.open')}<Icon of={ArrowUpRight} size={16} side="after" />
        </a>
      )}
      <p className="muted">{t('cms.preview.note')}</p>
    </aside>
  );
}
