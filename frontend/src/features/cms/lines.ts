/** One value per line, blanks left out. */
export function lines(s: string) {
  return s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
}
