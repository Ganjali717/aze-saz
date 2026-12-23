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

/** Two letters for the avatar: accounts have an e-mail and no name yet. */
export function initials(email: string): string {
  const [a = '', b = ''] = (email.split('@')[0] ?? '').split(/[._-]+/);
  return ((a[0] ?? '') + (b[0] ?? a[1] ?? '')).toUpperCase();
}
