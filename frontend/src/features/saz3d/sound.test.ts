import { describe, expect, it } from 'vitest';
import { crossed, fretOfKey, FRETS, midiOf, noteName, pitch, PLACEHOLDER, spanOf, touchAt } from './sound';
import { string } from './synth';

describe('the strings of the saz', () => {
  const t = { name: 'X', steps: [0, -5, -7] as [number, number, number], confirmed: true };
  it('tuning and fret give the pitch', () => {
    expect(pitch(69)).toBe(440);
    expect(pitch(midiOf(57, t, 0, 0))).toBeCloseTo(220, 6);
    expect(pitch(midiOf(57, t, 0, 12))).toBeCloseTo(440, 6);
    expect(pitch(midiOf(57, t, 1, 0))).toBeCloseTo(164.81, 2);
    expect(pitch(midiOf(57, t, 2, 7))).toBeCloseTo(220, 6);
    expect([57, 58, 60].map(noteName)).toEqual(['lya', 'lya diyez', 'do']);
  });
  it('nobody has confirmed the placeholders', () => {
    expect(PLACEHOLDER.tunings.map((x) => [x.name, x.confirmed])).toEqual([['Ayaq', false], ['Dübeyt', false], ['Misri', false]]);
  });
  it('keys hold frets, whatever the layout', () => {
    expect(['Digit1', 'Digit9', 'KeyQ', 'KeyO', 'KeyP', 'Digit0', 'Space'].map(fretOfKey)).toEqual([1, 9, 10, 18, null, null, null]);
  });
  it('the frets of the model are a semitone apart', () => {
    const [low, nut] = spanOf(0);
    const step = (y: number) => -12 * Math.log2((y - low) / (nut - low));
    FRETS.forEach((y, i) => { if (i > 0) expect(step(y) - step(FRETS[i - 1] ?? 0), `fret ${String(i + 1)}`).toBeCloseTo(1, 0); });
  });
  it('a touch finds the course and the fret', () => {
    expect(touchAt(0.12, 7.5)).toEqual({ course: 0, fret: 1 });
    expect(touchAt(0, 7.2)).toEqual({ course: 1, fret: 2 });
    expect(touchAt(-0.15, 3.1)).toEqual({ course: 2, fret: 19 });
    expect(touchAt(-0.17, 1.5)).toEqual({ course: 2, fret: null });
    expect(touchAt(0.8, 1.5)).toBeNull();
    expect(touchAt(0, 8.5)).toBeNull();
  });
  it('a swipe plays the courses in its order', () => {
    expect(crossed(-0.4, 0.4, 1.5)).toEqual([2, 1, 0]);
    expect(crossed(0.4, -0.4, 1.5)).toEqual([0, 1, 2]);
    expect(crossed(0.05, 0.1, 1.5)).toEqual([]);
  });
});

describe('the voice', () => {
  // The period that fits the wave best, by comparing it with itself.
  const heard = (wave: Float32Array, rate: number, near: number) => {
    let best = 0;
    let most = -Infinity;
    for (let lag = Math.floor(rate / near / 1.05); lag <= Math.ceil((rate / near) * 1.05); lag++) {
      let sum = 0;
      for (let i = 4000; i < 12000; i++) sum += (wave[i] ?? 0) * (wave[i + lag] ?? 0);
      if (sum > most) [most, best] = [sum, lag];
    }
    return rate / best;
  };
  it.each([110, 164.81, 220, 440])('a string of %s Hz sounds at %s Hz and dies away', (hz) => {
    let seed = 7;
    const wave = string(44100, hz, 1.5, () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; });
    expect(Math.abs(1200 * Math.log2(heard(wave, 44100, hz) / hz))).toBeLessThan(20);
    const loud = (from: number) => Math.sqrt(wave.slice(from, from + 4000).reduce((a, x) => a + x * x, 0) / 4000);
    expect(loud(50000)).toBeLessThan(loud(2000) * 0.6);
    expect(Math.max(...wave.map(Math.abs))).toBeLessThanOrEqual(1);
  });
});
