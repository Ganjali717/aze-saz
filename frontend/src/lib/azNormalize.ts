// Azerbaijani text rules for the UI. They mirror backend/internal/search/az.go
// and are tested against the shared vectors in testdata/az, so search
// highlighting folds text exactly the way the API searches it.

// Case mapping with the dotted/dotless i pairs: i ↔ İ, ı ↔ I.
export function azLower(s: string): string {
  return s.normalize('NFC').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
}

export function azUpper(s: string): string {
  return s.normalize('NFC').replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
}

const FOLD: Record<string, string> = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ş: 's', ç: 'c', ğ: 'g' };
const MARK = /\p{Mn}/u;
const SPACE = /\s/u;

// Folded form of one character (may be empty: combining marks vanish).
// Iterates code points, like the Go version iterates runes.
function foldChar(ch: string): string {
  let mapped = '';
  for (const c of azLower(ch)) mapped += FOLD[c] ?? c;
  let out = '';
  for (const c of mapped.normalize('NFD')) if (!MARK.test(c)) out += c;
  return out;
}

// Search key: lower case, ə→e ı→i ö→o ü→u ş→s ç→c ğ→g, accents dropped,
// whitespace collapsed and trimmed.
export function azFold(s: string): string {
  return foldWithMap(s).folded;
}

// azFold plus, for every folded character, the UTF-16 range [start, end)
// of the original text it came from. Used to map a match back.
export function foldWithMap(s: string): { folded: string; starts: number[]; ends: number[] } {
  let folded = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let space: [number, number] | null = null;
  let offset = 0;
  for (const ch of s.normalize('NFC')) {
    const start = offset;
    offset += ch.length;
    if (SPACE.test(ch)) {
      if (folded.length > 0) space = space ? [space[0], offset] : [start, offset];
      continue;
    }
    const f = foldChar(ch);
    if (!f) continue;
    if (space) {
      folded += ' ';
      starts.push(space[0]);
      ends.push(space[1]);
      space = null;
    }
    for (const c of f) {
      folded += c;
      starts.push(start);
      ends.push(offset);
    }
  }
  return { folded, starts, ends };
}

export interface TextPart {
  text: string;
  match: boolean;
}

// Splits `text` into parts where every occurrence of the folded `query`
// is marked; matching ignores case and Azerbaijani letters (qosma ≈ Qoşma).
export function highlight(text: string, query: string): TextPart[] {
  const q = azFold(query);
  const source = text.normalize('NFC');
  if (!q) return [{ text: source, match: false }];
  const { folded, starts, ends } = foldWithMap(source);
  const parts: TextPart[] = [];
  let last = 0;
  let from = 0;
  for (let i = folded.indexOf(q, from); i >= 0; i = folded.indexOf(q, from)) {
    const start = starts[i] ?? 0;
    const end = ends[i + q.length - 1] ?? source.length;
    if (start > last) parts.push({ text: source.slice(last, start), match: false });
    parts.push({ text: source.slice(start, end), match: true });
    last = end;
    from = i + q.length;
  }
  if (last < source.length) parts.push({ text: source.slice(last), match: false });
  return parts;
}
