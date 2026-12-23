/** Does the file match an `accept` list? By extension or by type: Windows
 * calls a CSV «application/vnd.ms-excel», so one match is enough. */
export function fits(file: { name: string; type: string }, accept: string): boolean {
  const name = file.name.toLowerCase();
  return accept.split(',').map((x) => x.trim().toLowerCase()).some((rule) => {
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return file.type.startsWith(rule.slice(0, -1));
    return rule !== '' && file.type === rule;
  });
}

/** «640 KB», «1,2 GB». */
export function sizeText(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  const text = n < 10 && i > 1 ? String(Math.round(n * 10) / 10) : String(Math.round(n));
  return `${text.replace('.', ',')} ${units[i] ?? ''}`;
}

export function typeOf(file: { name: string; type?: string }): 'audio' | 'video' | 'image' | 'doc' {
  const byType = file.type?.split('/')[0];
  if (byType === 'audio' || byType === 'video' || byType === 'image') return byType;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (['mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus'].includes(ext)) return 'audio';
  if (['mp4', 'webm', 'mov'].includes(ext)) return 'video';
  return ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ? 'image' : 'doc';
}
