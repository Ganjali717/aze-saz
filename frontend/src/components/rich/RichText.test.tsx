import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import type { MediaCard, RichNode, Source } from '../../api/types';
import { I18nProvider } from '../../i18n/I18nProvider';
import { RichText } from './RichText';

const text = (s: string, ...marks: RichNode['marks'] & object): RichNode => ({ type: 'text', text: s, marks });
const p = (...content: RichNode[]): RichNode => ({ type: 'paragraph', content });

const show = (content: RichNode[], more = {}) =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <RichText of={{ rich: { bio: { type: 'doc', content } }, ...more }} field="bio" plain="adi mətn" />
      </I18nProvider>
    </MemoryRouter>,
  );

describe('RichText', () => {
  it('draws the plain text when there is no formatting', () => {
    render(<MemoryRouter><I18nProvider><RichText of={{}} field="bio" plain="adi mətn" /></I18nProvider></MemoryRouter>);
    expect(screen.getByText('adi mətn').className).toBe('prose');
  });

  it('draws blocks, links and numbered footnotes', () => {
    const src = { id: 'src-1', title: 'Kitab', url: null } as Source;
    const { container } = show([
      { type: 'heading', attrs: { level: 2 }, content: [text('Həyatı')] },
      p(text('Ağkilsə', { type: 'bold' }, { type: 'link', attrs: { href: '/mekan/agkilse' } }), { type: 'footnote', attrs: { sourceId: 'src-1', text: 's. 5' } }),
      { type: 'stanza', content: [text('Dağlar'), { type: 'hardBreak' }, text('Durnalar')] },
    ], { richSources: [src] });
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Həyatı');
    expect(screen.getByRole('link', { name: 'Ağkilsə' }).getAttribute('href')).toBe('/mekan/agkilse');
    expect(container.querySelector('#bio-fn-1')?.textContent).toContain('Kitab. s. 5');
    expect(container.querySelector('.rich-stanza br')).not.toBeNull();
  });

  // The server refuses these; the page would not run them either.
  it('never follows an unsafe link or draws an unknown block', () => {
    const { container } = show([
      p(text('x', { type: 'link', attrs: { href: 'javascript:alert(1)' } }), text('<img src=x onerror=alert(1)>')),
      { type: 'html', attrs: { html: '<script>1</script>' } },
      { type: 'media', attrs: { id: 'gone' } },
    ]);
    expect(container.querySelector('a, img, script, figure')).toBeNull();
    expect(container.textContent).toBe('x<img src=x onerror=alert(1)>');
  });

  it('shows a picture with its author', async () => {
    const m = { id: 'm', slug: 'm', title: 'Saz', kind: 'image', author: 'A. Müəllif', license: 'CC BY', files: { images: [{ url: '/a.webp', mime: 'image/webp', width: 640 }] } } as unknown as MediaCard;
    show([{ type: 'media', attrs: { id: 'm', size: 'left', caption: 'Köhnə saz' } }], { richMedia: [m] });
    expect((await screen.findByRole('img', { name: 'Köhnə saz' })).closest('figure')?.className).toContain('left');
    expect(screen.getByText('A. Müəllif · CC BY')).toBeTruthy();
  });
});
