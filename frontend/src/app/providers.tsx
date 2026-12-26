import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCallback, useState, type ReactNode } from 'react';
import { setApiLang } from '../api/client';
import { splitLang } from '../i18n/address';
import { chosenLang } from '../i18n/chosen';
import type { Lang } from '../i18n/translate';
import { isNotFound } from '../lib/apiErrors';
import { LangRouter } from './LangRouter';
import { prefetchForPath } from './prefetch';

function createQueryClient() {
  setApiLang(chosenLang());
  const client = new QueryClient({
    // A 404 is an answer, not a failure: never retried.
    // gcTime: unused query data leaves memory after 5 minutes (M4.1).
    defaultOptions: { queries: { staleTime: 60_000, gcTime: 5 * 60_000, retry: (n, err) => n < 1 && !isNotFound(err) } },
  });
  prefetchForPath(client, splitLang(window.location.pathname).rest, window.location.search);
  return client;
}

// All app-wide context providers, outermost first.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  const onLang = useCallback(
    (lang: Lang) => {
      setApiLang(lang);
      // The texts of the records come in the new language too.
      void queryClient.invalidateQueries();
    },
    [queryClient],
  );
  return (
    <QueryClientProvider client={queryClient}>
      <LangRouter onLang={onLang}>{children}</LangRouter>
    </QueryClientProvider>
  );
}
