import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Instrument } from '../../api/types';
import { renderWithApp } from '../../test/render';
import { SazAnatomy } from './SazAnatomy';

const saz: Instrument = {
  sourceStatus: 'checking',
  rights: 'open',
  isSample: true,
  updatedAt: '2026-12-21T00:00:00Z',
  id: 'instrument-saz',
  slug: 'saz',
  name: 'Saz',
  altNames: [],
  summary: null,
  description: null,
  history: null,
  tradition: null,
  strings: null,
  frets: null,
  images: [],
  parts: [
    { key: 'qulaq', name: 'Qulaqlar', description: 'Açarlar.' },
    { key: 'qol', name: 'Qol', description: null },
  ],
};

describe('SazAnatomy', () => {
  it('renders nothing when the instrument has no parts', () => {
    renderWithApp(<SazAnatomy />, { queries: [[['instrument', 'saz'], { ...saz, parts: [] }]] });
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('renders parts as tabs with keyboard navigation', async () => {
    const { container } = renderWithApp(<SazAnatomy />, { queries: [[['instrument', 'saz'], saz]] });
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['1Qulaqlar', '2Qol']);
    expect(screen.getByRole('tabpanel').textContent).toContain('Açarlar.');
    tabs[0]?.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(tabs[1]);
    expect(tabs[1]?.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel').textContent).toContain('Təsvir hazırlanır.');
    expect(container.querySelectorAll('.hs')).toHaveLength(2);
  });
});
