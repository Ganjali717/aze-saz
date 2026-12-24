import { describe, expect, it } from 'vitest';
import type { AshiqCard, Place } from '../../api/types';
import { arrange, boxOf, type Label } from './labels';
import { countPerPlace, isPlaced, names } from './onMap';
import { shade } from './relief';

const label = (id: string, x: number, y: number, over: Partial<Label> = {}): Label => ({ id, x, y, w: 80, h: 20, ...over });
const view = { w: 600, h: 400 };

describe('names on the map', () => {
  it('never lie over one another and are never cut by the edge', () => {
    // A crowd, the same every time.
    const all = Array.from({ length: 140 }, (_, i) => label(String(i), (i * 197) % 600, (i * 89) % 400, { w: 50 + ((i * 31) % 70) }));
    const taken = [{ x: 0, y: 0, w: 200, h: 80 }];
    const put = arrange(all, view, taken);
    expect(put.size).toBeGreaterThan(20);
    const boxes = [...taken, ...all.flatMap((l) => { const s = put.get(l.id); return s ? [boxOf(l, s)] : []; })];
    for (const b of boxes) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.w).toBeLessThanOrEqual(view.w);
      expect(b.y + b.h).toBeLessThanOrEqual(view.h);
    }
    boxes.forEach((a, i) => { boxes.slice(i + 1).forEach((b) => { expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false); }); });
  });
  it('gives the place to the more important one, and turns the name from the edge', () => {
    const put = arrange([label('a', 300, 200), label('b', 302, 201), label('c', 590, 100)], view);
    expect(put.get('a')).toBe('right');
    expect(put.has('b')).toBe(false);
    expect(put.get('c')).toBe('left');
  });
  it('keeps the name of an area in the middle or leaves it out', () => {
    expect(arrange([label('lake', 300, 200, { area: true })], view).get('lake')).toBe('over');
    expect(arrange([label('lake', 10, 200, { area: true })], view).size).toBe(0);
  });
});

const place = (over: Partial<Place>) => ({ level: 'kend', name: 'Ad', historicalName: null, modernName: null, lat: 40.2, lon: 45.7, ...over }) as Place;

describe('villages', () => {
  it('are on the map only with a position inside the frame', () => {
    expect(isPlaced(place({}))).toBe(true);
    expect(isPlaced(place({ lat: null }))).toBe(false);
    expect(isPlaced(place({ lon: 49.8 }))).toBe(false);
    expect(isPlaced(place({ level: 'mahal' }))).toBe(false);
  });
  it('are called by the historical name first', () => {
    expect(names(place({ name: 'Yeni', historicalName: 'Köhnə', modernName: 'Yeni' }))).toEqual({ main: 'Köhnə', today: 'Yeni' });
    expect(names(place({ modernName: 'Ad' }))).toEqual({ main: 'Ad', today: null });
  });
  it('count an ashiq once in each place of the chain', () => {
    const a = (...slugs: string[]) => ({ places: slugs.map((slug) => ({ slug, name: slug })) }) as AshiqCard;
    expect(Object.fromEntries(countPerPlace([a('k', 'm'), a('k', 'k', 'm'), a('m')]))).toEqual({ k: 2, m: 3 });
  });
});

it('the hills become shade and light over the land', () => {
  const px = new Uint8ClampedArray([128, 128, 128, 255, 0, 0, 0, 255, 255, 255, 255, 255]);
  shade(px, [1, 2, 3], [200, 201, 202]);
  expect([...px.slice(3, 4)]).toEqual([0]); // flat: nothing
  expect([...px.slice(4, 7)]).toEqual([1, 2, 3]);
  expect([...px.slice(8, 11)]).toEqual([200, 201, 202]);
  expect(px[7]).toBeGreaterThan(100);
});
