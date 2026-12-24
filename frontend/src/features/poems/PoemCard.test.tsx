import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { firstLine } from './firstLine';
import { PoemCard } from './PoemCard';

const text = { original: '\n  Dağlar, səndə nə var  \nDurnalar', transcription: null, normalized: null, published: null, variants: [] };

describe('PoemCard', () => {
  it('shows the genre, the first line and the author', () => {
    const poem = { id: 'p', slug: 'p', title: 'Dağlar', genre: 'qosma', text, author: { slug: 'a', displayName: 'Nümunə aşıq 1' }, hava: null, sourceStatus: 'confirmed', rights: 'open', isSample: false };
    renderWithApp(<PoemCard poem={poem as never} />);
    expect(screen.getByText('Dağlar, səndə nə var')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Nümunə aşıq 1' }).getAttribute('href')).toBe('/ashiq/a');
  });

  it('cuts a long line at a word and has none without a text', () => {
    const long = firstLine({ text: { ...text, original: 'uzun '.repeat(40) } });
    expect(long).toMatch(/uzun…$/);
    expect(long?.length).toBeLessThan(95);
    expect(firstLine({ text: { ...text, original: ' ' } })).toBeNull();
  });
});
