import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { renderWithApp } from '../../test/render';
import { CmsApp } from './CmsApp';

// Audit A-004: a double click on «Saxla» sent two PUTs (two versions, two
// audit entries); on «Yarat» the second POST failed with 409 although the
// item was created. While a request runs, the editor sends nothing else.
describe('item editor', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends one request on a double click on save', async () => {
    const doc = {
      kind: 'ashiq', id: 'ashiq-a', workflow: 'in_edit', updatedAt: '2026-12-22T08:00:00Z', nextStates: ['in_review'],
      editorial: { sourceStatus: 'checking', rights: 'open', editorNote: null, sourceIds: [], isSample: false },
      fields: { id: 'ashiq-a', slug: 'a', displayName: 'İki' }, relations: [],
    };
    const calls = mockApi({
      '/cms/session': { user: { id: 'u1', email: 'admin@test.az', role: 'super_admin', csrfToken: 'x' } },
      '/cms/items/ashiq/ashiq-a': doc,
      '/cms/items/ashiq/ashiq-a/relations': doc,
      '/cms/items/ashiq/ashiq-a/versions': { items: [] },
    });
    renderWithApp(
      <Routes>
        <Route path="/cms/*" element={<CmsApp />} />
      </Routes>,
      { route: '/cms/material/ashiq/ashiq-a' },
    );
    const save = await screen.findByRole('button', { name: 'Yadda saxla' });
    const before = calls.length;
    fireEvent.click(save);
    fireEvent.click(save);
    await screen.findByText('Yadda saxlanıldı.');
    const puts = calls.slice(before).filter((c) => c === '/cms/items/ashiq/ashiq-a');
    // One save = one PUT of the item (the GET after it is the reload).
    const fetchMock = vi.mocked(fetch);
    const methods = fetchMock.mock.calls
      .slice(before)
      .filter(([u]) => (typeof u === 'string' ? u : u instanceof URL ? u.href : u.url).endsWith('/cms/items/ashiq/ashiq-a'))
      .map(([, init]) => init?.method ?? 'GET');
    expect(methods.filter((m) => m === 'PUT')).toHaveLength(1);
    expect(puts.length).toBeGreaterThan(0);
  });
});
