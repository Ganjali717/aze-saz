import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { QuickAccess } from './QuickAccess';

// Ganjali 25.12: no «0 mətn» while the poems wait for their texts.
it('says that the poems are being prepared instead of counting none', () => {
  const { unmount } = renderWithApp(<QuickAccess counts={{ ashiqs: 3, poems: 0 }} />);
  expect(screen.getByRole('link', { name: /Şeirlər/ }).textContent).toContain('hazırlanır');
  unmount();
  renderWithApp(<QuickAccess counts={{ ashiqs: 3, poems: 2 }} />);
  expect(screen.getByRole('link', { name: /Şeirlər/ }).textContent).toContain('2');
});
