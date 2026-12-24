import { describe, expect, it } from 'vitest';
import { translate } from '../../i18n/translate';
import type { MessageKey } from '../../i18n/az';
import { commandsFor, matches } from './commands';

const t = (k: MessageKey) => translate('az', k);
const find = (role: Parameters<typeof commandsFor>[0], q: string) =>
  commandsFor(role, t).filter((c) => matches(`${c.label} ${c.words}`, q)).map((c) => c.label);

describe('commands of the palette', () => {
  it('finds an action with or without Azerbaijani letters', () => {
    expect(find('content_editor', 'yeni şeir')).toEqual(['Yeni şeir']);
    expect(find('content_editor', 'YENI SEIR')).toEqual(['Yeni şeir']);
    expect(find('content_editor', 'seir yarat')).toEqual(['Yeni şeir']);
    expect(find('content_editor', 'şəkil yüklə')).toEqual(['Fayl yüklə']);
  });
  it('offers a media archivist media only', () => {
    expect(commandsFor('media_archivist', t).map((c) => c.label)).toEqual(['Yeni media', 'Fayl yüklə']);
  });
  it('matches the start of words, not their middle', () => {
    expect(matches('Zibil qutusu', 'qutu')).toBe(true);
    expect(matches('Zibil qutusu', 'tusu')).toBe(false);
  });
});
