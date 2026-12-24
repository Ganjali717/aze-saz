import { keepPreviousData, QueryClient, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useRoutes } from 'react-router-dom';
import { siteQuery } from '../../../api/site';
import { routes } from '../../../app/routes';
import { useI18n } from '../../../i18n/context';
import { Blocks } from '../../blocks/Blocks';
import type { PageDoc, PageView } from '../../blocks/types';
import { cms } from '../api';
import { errorText } from '../errors';
import { PreviewFrame } from '../PreviewFrame';
import { cleanPage } from './blockModel';
import { sitePath } from './useSiteDoc';
import { useLiveTheme } from './useLiveTheme';

const pages = routes[1]?.children ?? [];
const Main = () => useRoutes(pages);

/** The page with its blocks as they are now, saved or not. */
export function PagePreview({ docKey, at, value }: { docKey: string; at: string; value: PageDoc }) {
  const { t, lang } = useI18n();
  const vars = useLiveTheme();
  const [client] = useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 60_000 } } });
    // The part «main» is the built-in page: not the published blocks again.
    c.setQueryData(siteQuery().queryKey, { contacts: { email: null, phone: null, address: null }, socials: [], banner: null, maintenance: { on: false, message: null }, extra: {}, pages: {} });
    return c;
  });
  const typed = useDeferredValue(value);
  const sent = useMemo(() => cleanPage(typed), [typed]);
  const q = useQuery({
    queryKey: ['cms', 'site-preview', docKey, sent],
    queryFn: () => cms<PageView>('POST', `${sitePath(docKey)}/preview`, { value: sent, rev: 0 }),
    placeholderData: keepPreviousData,
    retry: false,
    gcTime: 10_000,
  });
  const own = docKey.startsWith('page:s/');
  const view = useMemo(() => (q.data ? <Blocks page={q.data} home={docKey === 'page:home'} own={own} main={<Main />} /> : null), [q.data, docKey, own]);
  return (
    <aside className="cms-preview" aria-label={t('cms.preview.title')}>
      <PreviewFrame client={client} at={at} lang={lang} vars={vars} start="desktop">
        {view}
      </PreviewFrame>
      {q.isError && <p className="cms-save bad" role="status">{errorText(q.error, t)}</p>}
    </aside>
  );
}
