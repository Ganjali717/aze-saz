export type Rgb = [number, number, number];

/** Turns the grey hills (128 is flat) into see-through shade and light, so the
 * land under them keeps the colour of the theme. In place. */
export function shade(px: Uint8ClampedArray, dark: Rgb, light: Rgb, strength = 0.62): void {
  for (let i = 0; i < px.length; i += 4) {
    const g = (px[i] ?? 128) - 128;
    const c = g < 0 ? dark : light;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
    // ±3 of 128 is what the compression leaves on flat ground and on the lake.
    px[i + 3] = Math.max(0, Math.abs(g) - 3) * 2 * strength;
  }
}
