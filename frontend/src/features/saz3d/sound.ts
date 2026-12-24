import type { SazSettings, SazTuning } from '../../api/site';

// The strings and the frets of assets/saz.glb, measured on the model (its
// height is 10): nine strings in three courses, nineteen frets a semitone
// apart. What the courses are tuned to comes from the settings of the site.
// No sound and no three.js here.

export const COURSES = [0, 1, 2] as const;
export type Course = (typeof COURSES)[number];

const BRIDGE = 0.695;
const NUT = 7.686;
/** x of each string at the bridge and at the nut, course by course. */
const STRINGS: readonly (readonly [number, number])[] = [
  [0.19, 0.105], [0.171, 0.086], [0.152, 0.066],
  [0.024, 0.029], [0, 0], [-0.024, -0.028],
  [-0.152, -0.067], [-0.171, -0.086], [-0.19, -0.105],
];
/** Height of the frets, the first by the nut. */
export const FRETS: readonly number[] = [7.369, 6.976, 6.626, 6.292, 5.981, 5.687, 5.41, 5.148, 4.901, 4.667, 4.447, 4.239, 4.043, 3.858, 3.683, 3.518, 3.362, 3.215, 3.076];

export const stringsOf = (c: Course) => STRINGS.slice(c * 3, c * 3 + 3);
const along = (y: number) => (y - BRIDGE) / (NUT - BRIDGE);
export const xAt = ([low, high]: readonly [number, number], y: number) => low + (high - low) * along(y);
const middle = (c: Course): readonly [number, number] => STRINGS[c * 3 + 1] ?? [0, 0];

/** Where a string sounds from: the bridge to the nut or to the fret held. */
export const spanOf = (fret: number): [from: number, to: number] => [BRIDGE, fret > 0 ? (FRETS[fret - 1] ?? NUT) : NUT];

/** The course under a point of the strings, and the fret: on the neck the one
 * that a finger there holds, over the body none (null). `wide`: how far from
 * the outer strings a touch still counts. */
export function touchAt(x: number, y: number, wide = 0.14): { course: Course; fret: number | null } | null {
  if (y < BRIDGE - 0.3 || y > NUT + 0.1) return null;
  const at = COURSES.map((c) => Math.abs(x - xAt(middle(c), y)));
  const near = Math.min(...at);
  const reach = xAt(middle(0), y) + wide;
  if (Math.abs(x) > reach) return null;
  const last = FRETS[FRETS.length - 1] ?? 0;
  return { course: at.indexOf(near) as Course, fret: y < last - 0.05 ? null : Math.min(FRETS.length, FRETS.filter((f) => f > y).length + 1) };
}

/** Courses crossed by a finger on its way from one x to another. */
export function crossed(from: number, to: number, y: number): Course[] {
  const hit = COURSES.filter((c) => { const x = xAt(middle(c), y); return (from < x && to >= x) || (from > x && to <= x); });
  return to > from ? hit.reverse() : hit;
}

/** Number keys hold frets 1–9, the row under them 10–18. By place on the
 * keyboard, so that every layout plays alike. */
const ROWS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO'];
export function fretOfKey(code: string): number | null {
  const i = ROWS.indexOf(code);
  return i < 0 ? null : i + 1;
}

/** As long as the editors have set none: names of the brief, intervals that
 * nobody has confirmed (backend: defaultSaz). */
export const PLACEHOLDER: SazSettings = {
  base: 57,
  tunings: [
    { name: 'Ayaq', steps: [0, -5, -7], confirmed: false },
    { name: 'Dübeyt', steps: [0, -7, -5], confirmed: false },
    { name: 'Misri', steps: [0, -5, -12], confirmed: false },
  ],
};

export const midiOf = (base: number, t: SazTuning, course: Course, fret: number) => base + t.steps[course] + fret;
export const pitch = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const NOTES = ['do', 'do diyez', 're', 're diyez', 'mi', 'fa', 'fa diyez', 'sol', 'sol diyez', 'lya', 'lya diyez', 'si'];
export const noteName = (midi: number) => NOTES[((midi % 12) + 12) % 12] ?? '';
