import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nProvider';
import { Pagination } from './Pagination';
import { pagesShown } from './paging';

describe('the numbers of pages', () => {
  it('show the ends, the neighbours and «…» only where two or more are left out', () => {
    expect(pagesShown(1, 1)).toEqual([1]);
    expect(pagesShown(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pagesShown(1, 23)).toEqual([1, 2, 3, 4, 5, null, 23]);
    expect(pagesShown(5, 23)).toEqual([1, null, 4, 5, 6, null, 23]);
    expect(pagesShown(12, 23)).toEqual([1, null, 11, 12, 13, null, 23]);
    expect(pagesShown(23, 23)).toEqual([1, null, 19, 20, 21, 22, 23]);
    for (let pages = 1; pages < 40; pages++) {
      for (let p = 1; p <= pages; p++) {
        const got = pagesShown(p, pages);
        expect(got).toContain(p);
        got.forEach((n, i) => { if (n === null) expect((got[i + 1] ?? 0) - (got[i - 1] ?? 0)).toBeGreaterThan(2); });
      }
    }
  });
});

describe('Pagination', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const top = createRef<HTMLDivElement>();
  const show = (p: Partial<Parameters<typeof Pagination>[0]>) => {
    const onPage = vi.fn();
    const onSize = vi.fn();
    const ui = (more: typeof p) => (
      <I18nProvider>
        <div ref={top} tabIndex={-1} data-testid="top" />
        <Pagination page={1} size={50} total={1137} onPage={onPage} onSize={onSize} top={top} settled {...p} {...more} />
      </I18nProvider>
    );
    const { rerender } = render(ui({}));
    return { onPage, onSize, again: (more: typeof p) => { rerender(ui(more)); } };
  };

  it('says where it is, marks the page and turns by the buttons', () => {
    const { onPage, onSize } = show({ page: 3 });
    expect(screen.getByText('101–150 / 1 137')).toBeTruthy();
    const nav = screen.getByRole('navigation', { name: 'Səhifələmə' });
    expect(within(nav).getByRole('button', { name: 'Səhifə 3' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(within(nav).getByRole('button', { name: 'Səhifə 3' }));
    expect(onPage).not.toHaveBeenCalled();
    fireEvent.click(within(nav).getByRole('button', { name: 'Növbəti səhifə' }));
    fireEvent.click(within(nav).getByRole('button', { name: 'Səhifə 23' }));
    expect(onPage.mock.calls).toEqual([[4], [23]]);
    fireEvent.change(screen.getByLabelText('Səhifədə'), { target: { value: '100' } });
    expect(onSize).toHaveBeenCalledWith(100);
  });
  it('gives the focus to the list when the new rows are there, not before', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const { again } = show({});
    fireEvent.click(screen.getByRole('button', { name: 'Səhifə 2' }));
    again({ page: 2, settled: false });
    expect(document.activeElement).not.toBe(screen.getByTestId('top'));
    again({ page: 2, settled: true });
    expect(document.activeElement).toBe(screen.getByTestId('top'));
    expect(scroll).toHaveBeenCalledTimes(1);
  });
  it('goes to the last page when the asked one is gone', () => {
    const { onPage } = show({ page: 9, total: 120 });
    expect(onPage).toHaveBeenCalledWith(3, true);
  });
  it('is absent for an empty list, and has no buttons for one page', () => {
    show({ total: 0 });
    expect(screen.queryByText(/\//)).toBeNull();
    show({ total: 7 });
    expect(screen.getByText('1–7 / 7')).toBeTruthy();
    expect(screen.queryByRole('navigation')).toBeNull();
  });
});
