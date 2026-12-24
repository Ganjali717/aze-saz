// The neck of a saz under the header (EM 24.12): three strings from thick to
// thin over tied frets, which come closer to each other towards the body.
const W = 1000;
const FRETS = 22;
const last = 1 - 2 ** (-(FRETS + 0.5) / 12);
const frets = Array.from({ length: FRETS }, (_, i) => Math.round((W * (1 - 2 ** (-(i + 1) / 12))) / last));

export function StringsBand() {
  return (
    <svg className="strings" viewBox={`0 0 ${String(W)} 22`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="strings-edge" d={`M0 .5H${String(W)}`} />
      <path className="strings-frets" d={frets.map((x) => `M${String(x)} 4V18`).join('')} />
      {[7, 11, 15].map((y) => (
        <path key={y} className="strings-one" d={`M0 ${String(y)}H${String(W)}`} />
      ))}
    </svg>
  );
}
