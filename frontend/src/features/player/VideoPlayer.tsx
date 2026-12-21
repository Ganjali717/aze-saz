import { useEffect, useRef, useState } from 'react';
import type { MediaFiles } from '../../api/types';
import { useI18n } from '../../i18n/context';
import './player.css';

// HLS video (M3.5): native HLS where the browser has it (Safari), hls.js
// elsewhere — loaded only when a video is on the page. Full width, native
// controls (keyboard and ≥ 44 px targets come with them).
export function VideoPlayer({ title, video }: { title: string; video: NonNullable<MediaFiles['video']> }) {
  const { t } = useI18n();
  const el = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const v = el.current;
    if (!v) return;
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = video.hls;
      return;
    }
    let destroy: () => void = () => {
      // replaced once hls.js is attached
    };
    let live = true;
    void import('hls.js/light')
      .then(({ default: Hls }) => {
        if (!live) return;
        if (!Hls.isSupported()) {
          setError(true);
          return;
        }
        const hls = new Hls({ maxBufferLength: 30 });
        hls.on(Hls.Events.ERROR, (_e, data) => {
          if (data.fatal) setError(true);
        });
        hls.loadSource(video.hls);
        hls.attachMedia(v);
        destroy = () => {
          hls.destroy();
        };
      })
      .catch(() => {
        setError(true);
      });
    return () => {
      live = false;
      destroy();
    };
  }, [video.hls]);
  return (
    <figure className="vplayer" style={{ aspectRatio: video.width && video.height ? `${String(video.width)} / ${String(video.height)}` : '16 / 9' }}>
      <video ref={el} controls preload="none" poster={video.poster} aria-label={title} playsInline />
      {error && <figcaption className="note pom">{t('player.error')}</figcaption>}
    </figure>
  );
}
