/** A title with *a part* in italics, as the design sets its headings. */
export function Emphasis({ text }: { text: string }) {
  return text.split('*').map((s, i) => (i % 2 ? <em key={i}>{s}</em> : s));
}
