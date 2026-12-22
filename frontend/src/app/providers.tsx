import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { I18nProvider } from '../i18n/I18nProvider';
import { isNotFound } from '../lib/apiErrors';
import { prefetchForPath } from './prefetch';

function createQueryClient() {
  const client = new QueryClient({
    // A 404 is an answer, not a failure: never retried.
    // gcTime: unused query data leaves memory after 5 minutes (M4.1).
    defaultOptions: { queries: { staleTime: 60_000, gcTime: 5 * 60_000, retry: (n, err) => n < 1 && !isNotFound(err) } },
  });
  prefetchForPath(client, window.location.pathname, window.location.search);
  return client;
}

// All app-wide context providers, outermost first.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <BrowserRouter>{children}</BrowserRouter>
      </I18nProvider>
    </QueryClientProvider>
  );
}
