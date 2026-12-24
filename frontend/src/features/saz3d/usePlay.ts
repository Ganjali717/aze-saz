import { useCallback, useEffect, useRef, useState } from 'react';
import type { SazSettings } from '../../api/site';
import { midiOf, noteName, pitch, type Course } from './sound';
import type { Synth } from './synth';

const STRUM_S = 0.028;

/** Playing: the sound (which loads and starts only here), the tuning, the
 * fret held on the first course and the last note. */
export function usePlay(settings: SazSettings, onRing: (course: Course, fret: number) => void) {
  const synth = useRef<Synth | null>(null);
  const [on, setOn] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [tuning, setTuning] = useState(0);
  const [fret, setFret] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState<{ course: Course; fret: number; name: string; n: number } | null>(null);
  const now = settings.tunings[tuning] ?? settings.tunings[0];
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      void synth.current?.close();
      synth.current = null;
    };
  }, []);

  /** Called from a click: a page may sound only after one. */
  const start = async () => {
    setState('loading');
    try {
      if (!synth.current) {
        const { Synth: Voice } = await import('./synth');
        if (!alive.current) return;
        synth.current = new Voice();
        synth.current.volume(volume, muted);
      }
      await synth.current.wake();
      setOn(true);
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  const stop = () => { setOn(false); };

  const pluck = useCallback(
    (course: Course, at: number, later = 0) => {
      if (!now || !synth.current) return;
      const midi = midiOf(settings.base, now, course, at);
      void synth.current.wake();
      synth.current.pluck(course, pitch(midi), later);
      onRing(course, at);
      setNote((x) => ({ course, fret: at, name: noteName(midi), n: (x?.n ?? 0) + 1 }));
    },
    [now, settings.base, onRing],
  );
  /** All the courses, the fret held on the first of them. */
  const strum = useCallback(() => { ([2, 1, 0] as const).forEach((c, i) => { pluck(c, c === 0 ? fret : 0, i * STRUM_S); }); }, [pluck, fret]);
  const level = (v: number, m: boolean) => {
    setVolume(v);
    setMuted(m);
    synth.current?.volume(v, m);
  };
  return { on, state, start, stop, tunings: settings.tunings, tuning, setTuning, now, fret, setFret, pluck, strum, volume, muted, level, note, running: () => synth.current?.ctx.state };
}
