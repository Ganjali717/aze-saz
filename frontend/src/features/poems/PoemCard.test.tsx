import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { PoemCard } from './PoemCard';

// Audit A-001: «Hava::» — the label already ends with a colon.
describe('PoemCard', () => {
  it('shows «Hava: name» with one colon', () => {
    const poem = {
      id: 'p', slug: 'p', title: 'Təcnis', genre: 'tecnis', topic: 'veten', ashiq: null, hava: { slug: 'ruhani', name: 'Ruhani' },
      sourceStatus: 'checking', rights: 'open', isSample: true,
    };
    const { container } = renderWithApp(<PoemCard poem={poem as never} tone="gold" />);
    expect(container.textContent).toContain('Hava: Ruhani');
    expect(container.textContent).not.toContain('Hava::');
    expect(screen.getByRole('link', { name: 'Ruhani' })).toBeTruthy();
  });
});
