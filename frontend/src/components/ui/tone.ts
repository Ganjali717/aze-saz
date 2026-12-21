export type ArtTone = 'teal' | 'pom' | 'gold' | 'night' | 'parch';
const tones: ArtTone[] = ['teal', 'pom', 'gold', 'night', 'parch'];

// A stable tone per position, so a grid alternates colours like the prototype.
export function toneAt(i: number): ArtTone {
  return tones[i % tones.length] ?? 'teal';
}
