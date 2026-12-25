import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { MediaFiles } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import './player.css';
import { Icon } from '../../components/ui/Icon';
import { Pause, Play } from '../../components/ui/icons';

// Audio player of M3.5: the prototype player with a waveform drawn from the
// server's peaks. The waveform is a slider (arrows seek 5 s), the button is
// ≥ 44 px; nothing plays until the visitor asks.
export function AudioPlayer({ title, subtitle, audio, autoPlay = false }: { title: string; subtitle?: string; audio: NonNullable<MediaFiles['audio']>; /** The visitor has just asked for it with another button. */ autoPlay?: boolean }) {
  const { t } = useI18n();
  const el = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const duration = audio.durationSec || 0;
  const peaks = audio.peaks && audio.peaks.length > 0 ? audio.peaks : Array.from({ length: 120 }, () => 0.3);
  const step = Math.max(1, Math.floor(peaks.length / 120));
  const bars = peaks.filter((_, i) => i % step === 0);
  const progress = duration > 0 ? Math.min(1, time / duration) : 0;

  useEffect(() => {
    const a = el.current;
    if (!a) return;
    const onTime = () => { setTime(a.currentTime); };
    const onPlay = () => { setPlaying(true); };
    const onPause = () => { setPlaying(false); };
    const onError = () => { setError(true); };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('play', onPlay);
    a.addEventListener('pause', onPause);
    a.addEventListener('error', onError);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('play', onPlay);
      a.removeEventListener('pause', onPause);
      a.removeEventListener('error', onError);
    };
  }, []);

  // The button that was pressed is gone: the focus goes on to the player's.
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!autoPlay) return;
    button.current?.focus();
    void el.current?.play().catch(() => undefined); // refused by the browser: the button is there
  }, [autoPlay]);

  const toggle = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => { setError(true); });
    else a.pause();
  };
  const seek = (to: number) => {
    const a = el.current;
    if (!a || duration === 0) return;
    a.currentTime = Math.max(0, Math.min(duration, to));
    setTime(a.currentTime);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') seek(time + 5);
    else if (e.key === 'ArrowLeft') seek(time - 5);
    else if (e.key === 'Home') seek(0);
    else if (e.key === 'End') seek(duration);
    else return;
    e.preventDefault();
  };

  return (
    <div className="player player--live" role="group" aria-label={t('player.label')}>
      <audio ref={el} src={audio.url} preload="metadata" />
      <button ref={button} type="button" className="pbtn" onClick={toggle} aria-label={playing ? t('player.pause') : t('player.play')} disabled={error}>
        <Icon of={playing ? Pause : Play} solid />
      </button>
      <div className="ptrack">
        <b>{title}</b>
        <small>{error ? t('player.error') : subtitle}</small>
        <div
          className="wave"
          role="slider"
          tabIndex={0}
          aria-label={t('player.seek')}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={`${formatDuration(Math.round(time)) ?? '0:00'} / ${formatDuration(Math.round(duration)) ?? '—'}`}
          onKeyDown={onKey}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            seek(((e.clientX - r.left) / r.width) * duration);
          }}
        >
          {bars.map((p, i) => (
            <span key={i} className={i / bars.length < progress ? 'on' : undefined} style={{ height: `${String(Math.max(8, Math.round(p * 100)))}%` }} />
          ))}
        </div>
      </div>
      <span className="ptime">
        {formatDuration(Math.round(time)) ?? '0:00'} / {formatDuration(Math.round(duration)) ?? '—:—'}
      </span>
    </div>
  );
}
