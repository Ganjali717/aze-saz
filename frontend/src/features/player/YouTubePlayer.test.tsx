import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithApp } from '../../test/render';
import { YouTubeSource } from '../cms/YouTubeSource';
import { YouTubePlayer } from './YouTubePlayer';

describe('YouTube', () => {
  it('loads the youtube-nocookie iframe only after the click', () => {
    const { container } = renderWithApp(<YouTubePlayer title="Göyçə gülü" video={{ id: 'aaaaaaaaaaa', start: 65, channel: 'Aşıq kanalı' }} />);
    expect(container.querySelector('iframe')).toBeNull();
    // Not mirrored yet: a neutral poster, never a picture from YouTube.
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.yt-poster')?.classList.contains('art-night')).toBe(true);
    const link = screen.getByRole('link', { name: 'YouTube · Aşıq kanalı' });
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=aaaaaaaaaaa&t=65s');
    fireEvent.click(screen.getByRole('button', { name: 'Oxut: Göyçə gülü' }));
    expect(container.querySelector('iframe')?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/aaaaaaaaaaa?autoplay=1&rel=0&start=65');
  });

  it('shows our copy of the cover', () => {
    const { container } = renderWithApp(<YouTubePlayer title="A" video={{ id: 'aaaaaaaaaaa' }} poster="https://media.example/m/1/youtube.webp" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://media.example/m/1/youtube.webp');
    expect(container.innerHTML).not.toMatch(/ytimg|<iframe/);
  });

  it('offers YouTube in the CMS only for open material', () => {
    renderWithApp(<YouTubeSource value={null} rights="portal_only" kind="video" onChange={() => undefined} />);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'YouTube linki' }).disabled).toBe(true);
    expect(screen.getByText('YouTube yalnız açıq giriş (public) materiallar üçündür.')).toBeTruthy();
  });
});
