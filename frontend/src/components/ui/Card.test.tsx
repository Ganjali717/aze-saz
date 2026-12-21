import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { Card } from './Card';

const base = { to: '/x', glyph: 'A', tone: 'teal' as const, tags: ['XX əsr', 'Kənd'] as [string, string], status: 'checking' as const, title: 'Aşıq A' };

describe('Card marks', () => {
  it('shows «Yoxlanılır» only for a draft (preview of dev/staging)', () => {
    const { unmount } = renderWithApp(<Card {...base} isSample={false} isDraft />);
    expect(screen.getByText('Yoxlanılır').getAttribute('title')).toBe('Elmi redaksiya yoxlamasındadır, hələ dərc olunmayıb');
    expect(screen.queryByText('Nümunə')).toBeNull();
    unmount();
    renderWithApp(<Card {...base} isSample />);
    expect(screen.queryByText('Yoxlanılır')).toBeNull();
    expect(screen.getByText('Nümunə')).toBeTruthy();
  });
});
