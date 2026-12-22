import { useState } from 'react';
import type { YouTubeRef } from '../../api/types';
import { useI18n } from '../../i18n/context';
import './youtube.css';

// "Lite" YouTube player (EM 2026-12-22): a thumbnail and a play button in the
// site's style; the youtube-nocookie iframe loads only after the click, so
// the page makes no request to YouTube before that and nothing shifts (the
// box has a fixed 16:9 ratio). Audio from YouTube uses the same player.
export function YouTubePlayer({ title, video, audio = false }: { title: string; video: YouTubeRef; audio?: boolean }) {
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  const start = video.start ? `&start=${String(video.start)}` : '';
  const watch = `https://www.youtube.com/watch?v=${video.id}${video.start ? `&t=${String(video.start)}s` : ''}`;
  return (
    <figure className={`yt${audio ? ' yt-audio' : ''}`}>
      <div className="yt-box">
        {on ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0${start}`}
            title={title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        ) : (
          <button type="button" className="yt-poster" onClick={() => { setOn(true); }} aria-label={t('yt.play').replace('{title}', title)}>
            <img src={`https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`} alt="" width="480" height="360" loading="lazy" decoding="async" />
            <span className="yt-btn" aria-hidden="true">▶</span>
          </button>
        )}
      </div>
      <figcaption>
        <a href={watch} target="_blank" rel="noopener noreferrer">
          {t('yt.source')}
          {video.channel ? ` · ${video.channel}` : ''}
        </a>
        {!on && <span className="muted"> — {t('yt.consent')}</span>}
      </figcaption>
    </figure>
  );
}
