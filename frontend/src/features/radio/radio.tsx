import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiGet } from '../../api/client';
import type { MediaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { hushOthers } from '../../lib/hushOthers';
import { RadioContext } from './context';
import './radio.css';
import { Icon } from '../../components/ui/Icon';
import { Pause, Play, SkipForward, X } from '../../components/ui/icons';

// «Göyçə radiosu»: the recordings of the archive one after another, in a
// random order, while the visitor reads. Nothing is loaded or played before
// the button is pressed; without a single recording there is no button.
export function RadioProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const el = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(0);
  // The page itself comes first: the radio looks for recordings after it.
  const [rested, setRested] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => { setRested(true); }, 1500);
    return () => { window.clearTimeout(timer); };
  }, []);
  // One sound at a time, the players of the pages included (QA #225).
  useEffect(() => {
    const one = (e: Event) => { hushOthers(e.target); };
    document.addEventListener('play', one, true);
    return () => { document.removeEventListener('play', one, true); };
  }, []);
  const q = useQuery({ enabled: rested, queryKey: ['radio'], queryFn: () => apiGet<{ items: MediaCard[] }>('/media?kind=audio&limit=100'), staleTime: 10 * 60_000 });
  const [seed] = useState(() => Math.random());
  const list = useMemo(() => {
    // Open audio with a file of our own.
    const items = (q.data?.items ?? []).filter((m) => m.files?.audio);
    const from = Math.floor(seed * items.length);
    return [...items.slice(from), ...items.slice(0, from)];
  }, [q.data, seed]);
  const track = list[at % Math.max(1, list.length)];
  const src = track?.files?.audio?.url;

  const toggle = useCallback(() => {
    const a = el.current;
    if (!a) return;
    setOn(true);
    if (a.paused) void a.play().catch(() => { setPlaying(false); });
    else a.pause();
  }, []);
  const next = () => { setAt((n) => n + 1); };
  const stop = () => {
    el.current?.pause();
    setOn(false);
  };
  const value = useMemo(() => ({ available: list.length > 0, playing, toggle }), [list.length, playing, toggle]);
  return (
    <RadioContext.Provider value={value}>
      {children}
      {src && (
        <audio
          ref={el}
          src={src}
          preload="none"
          autoPlay={on}
          onPlay={() => { setPlaying(true); }}
          // Not «play»: a browser without a sound device says that first and
          // the error after it, and the round never ended (QA #224).
          onTimeUpdate={(e) => { if (failed > 0 && e.currentTarget.currentTime > 0) setFailed(0); }}
          onPause={() => { setPlaying(false); }}
          onEnded={next}
          onError={() => {
            // A broken file is passed over; when all are broken it stops.
            setFailed((n) => n + 1);
            if (failed + 1 < list.length) next();
            else setPlaying(false);
          }}
        />
      )}
      {on && track && (
        <section className="radio" aria-label={t('radio.title')}>
          <button type="button" className="radio-btn" aria-label={t(playing ? 'player.pause' : 'player.play')} onClick={toggle}>
            <Icon of={playing ? Pause : Play} solid />
          </button>
          <div>
            <small>{failed >= list.length ? t('player.error') : t('radio.now')}</small>
            <Link to={paths.mediaItem(track.slug)}>{track.title}</Link>
          </div>
          {list.length > 1 && (
            <button type="button" className="radio-x" aria-label={t('radio.next')} onClick={next}>
              <Icon of={SkipForward} />
            </button>
          )}
          <button type="button" className="radio-x" aria-label={t('radio.close')} onClick={stop}>
            <Icon of={X} />
          </button>
        </section>
      )}
    </RadioContext.Provider>
  );
}
