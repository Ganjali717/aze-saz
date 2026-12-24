// Small display formatters. Null in, null out: unknown stays unknown.

export function formatDuration(sec: number | null): string | null {
  if (sec === null || !Number.isFinite(sec) || sec < 0) return null;
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Browsers without Azerbaijani data write «M12» for a month.
const azMonths = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

const dateFormats = new Map<string, Intl.DateTimeFormat>();

// "2026-12-21" or an ISO timestamp → "21 dekabr 2026" (in the UI language).
export function formatDate(iso: string | null, lang: string): string | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return null;
  if (lang === 'az') return `${String(d.getUTCDate())} ${azMonths[d.getUTCMonth()] ?? ''} ${String(d.getUTCFullYear())}`;
  let f = dateFormats.get(lang);
  if (!f) {
    f = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    dateFormats.set(lang, f);
  }
  return f.format(d);
}
