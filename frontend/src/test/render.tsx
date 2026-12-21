import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Meta } from '../api/meta';
import { I18nProvider } from '../i18n/I18nProvider';

export const sampleMeta: Meta = {
  sourceStatuses: [
    { value: 'confirmed', label: 'Təsdiqlənib' },
    { value: 'checking', label: 'Mənbə yoxlanılır' },
    { value: 'oral', label: 'Şifahi məlumat' },
    { value: 'disputed', label: 'Mübahisəli' },
  ],
  rights: [
    { value: 'open', label: 'Açıq giriş' },
    { value: 'restricted', label: 'Məhdud giriş' },
    { value: 'biblio_only', label: 'Yalnız biblioqrafik qeyd' },
  ],
  ashiqRoles: [{ value: 'ustad', label: 'Ustad' }],
  havaFeatures: [
    { value: 'audio', label: 'Audio' },
    { value: 'notation', label: 'Not' },
  ],
  mediaKinds: [{ value: 'video', label: 'Video' }],
  placeLevels: [
    { value: 'mahal', label: 'Mahal' },
    { value: 'rayon', label: 'Rayon' },
    { value: 'kend', label: 'Kənd' },
  ],
  searchCategories: [
    { value: 'ashiq', label: 'Aşıq' },
    { value: 'hava', label: 'Hava' },
    { value: 'sheir', label: 'Şeir' },
    { value: 'kitab', label: 'Kitab' },
    { value: 'meqale', label: 'Məqalə' },
    { value: 'muhit', label: 'Mühit' },
    { value: 'yer', label: 'Yer adı' },
    { value: 'media', label: 'Media' },
    { value: 'ders', label: 'Dərs' },
  ],
  taxonomies: {
    poem_genre: [
      { slug: 'qosma', label: { az: 'Qoşma', en: null, ru: null } },
      { slug: 'diger', label: { az: 'Digər', en: 'Other', ru: null } },
    ],
    pub_type: [{ slug: 'kitab', label: { az: 'Kitab', en: null, ru: null } }],
  },
  alphabet: ['A', 'B', 'Ə'],
  periods: [],
  havaGroups: [],
};

// Shows the current URL so tests can assert navigation.
function LocationProbe() {
  const loc = useLocation();
  return <output data-testid="location">{loc.pathname + loc.search}</output>;
}

// Renders `ui` inside the app providers with /meta (and any `data`, keyed by
// query key) pre-seeded, so no network is involved.
export function renderWithApp(
  ui: ReactElement,
  {
    route = '/',
    meta = sampleMeta,
    data = {},
    queries = [],
  }: { route?: string; meta?: Meta; data?: Record<string, unknown>; queries?: [readonly unknown[], unknown][] } = {},
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['meta'], meta);
  for (const [key, value] of Object.entries(data)) client.setQueryData([key], value);
  for (const [key, value] of queries) client.setQueryData(key, value);
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route
              path="*"
              element={
                <>
                  {ui}
                  <LocationProbe />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  );
}
