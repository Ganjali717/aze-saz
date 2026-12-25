import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Link, Route, Routes, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScrollToTop } from './ScrollToTop';

function Page({ name }: { name: string }) {
  const go = useNavigate();
  return (
    <main id="main" tabIndex={-1}>
      <h1>{name}</h1>
      <Link to="/b">to b</Link>
      <button type="button" onClick={() => { void go(-1); }}>back</button>
    </main>
  );
}

function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/a" element={<Page name="A" />} />
        <Route path="/b" element={<Page name="B" />} />
      </Routes>
    </>
  );
}

describe('ScrollToTop', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('opens a new page at its top with focus on the main area, but not on first load or on Back', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={['/a']}><App /></MemoryRouter>);
    expect(scroll).not.toHaveBeenCalled();

    await user.click(screen.getByRole('link', { name: 'to b' }));
    expect(screen.getByRole('heading', { name: 'B' })).toBeTruthy();
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'instant' });
    expect(document.activeElement?.id).toBe('main');

    await user.click(screen.getByRole('button', { name: 'back' }));
    expect(screen.getByRole('heading', { name: 'A' })).toBeTruthy();
    expect(scroll).toHaveBeenCalledTimes(1);
  });
});
