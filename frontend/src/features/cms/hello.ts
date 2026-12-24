// Small texts of the CMS frame.

export function greeting(hour: number): 'cms.hello.morning' | 'cms.hello.day' | 'cms.hello.evening' {
  if (hour >= 5 && hour < 12) return 'cms.hello.morning';
  return hour >= 12 && hour < 18 ? 'cms.hello.day' : 'cms.hello.evening';
}

// Written out: Chromium ships no Azerbaijani date names (Intl answers
// «Wed, 23 M12»), and the CMS must read the same in every browser.
const WEEKDAYS = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];

/** «Çərşənbə, 23 dekabr» */
export const today = (d: Date): string => `${WEEKDAYS[d.getDay()] ?? ''}, ${String(d.getDate())} ${MONTHS[d.getMonth()] ?? ''}`;

const two = (n: number) => String(n).padStart(2, '0');

/** «23.12.2026, 09:05», in the editor's own time zone. */
export function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${String(d.getFullYear())}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}

// Names the editors gave themselves, by e-mail: comments, versions and the
// journal keep only the address.
const names = new Map<string, string>();
export function rememberNames(list: { email: string; name?: string }[]): void {
  names.clear();
  for (const p of list) if (p.name) names.set(p.email.toLowerCase(), p.name);
}
const nameOf = (email: string) => names.get(email.toLowerCase());

/** Two letters for the avatar. */
export function initials(email: string, name = nameOf(email)): string {
  const [a = '', b = ''] = name ? name.split(/\s+/) : (email.split('@')[0] ?? '').split(/[._-]+/);
  const two = (a[0] ?? '') + (b[0] ?? a[1] ?? '');
  // «i» is «İ» in a name, but an address is Latin.
  return name ? two.toLocaleUpperCase('az') : two.toUpperCase();
}

const SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];

/** «indi», «12 dəq», «1 saat», «dünən», «22 dek», «22 dek 2025». */
export function ago(iso: string, now: Date): { text: string; full: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { text: '—', full: '' };
  const full = when(iso);
  const min = Math.floor((now.getTime() - d.getTime()) / 60_000);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (min < 1) return { text: 'indi', full };
  if (min < 60) return { text: `${String(min)} dəq`, full };
  if (days === 0) return { text: `${String(Math.floor(min / 60))} saat`, full };
  if (days === 1) return { text: 'dünən', full };
  const date = `${String(d.getDate())} ${SHORT[d.getMonth()] ?? ''}`;
  return { text: d.getFullYear() === now.getFullYear() ? date : `${date} ${String(d.getFullYear())}`, full };
}

/** 1278 → «1 278» (does not break). */
export const num = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');

/** The name of an editor; until there is one, «nigar.memmedova@…» → «Nigar M.». */
export function personName(email: string): string {
  const own = nameOf(email);
  if (own) return own;
  const [a = '', b = ''] = (email.split('@')[0] ?? '').split(/[._-]+/);
  const up = (s: string) => s.charAt(0).toUpperCase();
  return b ? `${up(a)}${a.slice(1)} ${up(b)}.` : `${up(a)}${a.slice(1)}`;
}

const TRASH_DAYS = 30; // backend cms.TrashTTL
/** Days until a deleted item is gone for good. */
export const daysLeft = (deletedAt: string, now: Date): number => Math.max(0, TRASH_DAYS - Math.floor((now.getTime() - new Date(deletedAt).getTime()) / 86_400_000));
