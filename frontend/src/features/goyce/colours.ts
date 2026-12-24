import type { Rgb } from './relief';
import type { Colours } from './view';

/** The colours of the map from the tokens of the theme and the vision mode.
 * A token may hold any CSS colour, color-mix() too: a pixel of it is read. */
export function mapColours(el: HTMLElement): Colours {
  const g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const probe = document.createElement('i');
  el.append(probe);
  const read = (token: string): Rgb => {
    probe.style.color = `var(${token})`;
    if (!g) return [128, 128, 128];
    g.fillStyle = getComputedStyle(probe).color;
    g.fillRect(0, 0, 1, 1);
    const [r = 0, gr = 0, b = 0] = g.getImageData(0, 0, 1, 1).data;
    return [r, gr, b];
  };
  const out = {
    land: read('--map-land'), water: read('--map-water'), shore: read('--map-shore'), road: read('--map-road'),
    contour: read('--map-contour'), dark: read('--map-dark'), light: read('--map-light'),
    plain: document.documentElement.classList.contains('v-contrast'),
  };
  probe.remove();
  return out;
}
