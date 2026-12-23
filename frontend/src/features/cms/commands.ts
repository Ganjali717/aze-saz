import type { MessageKey } from '../../i18n/az';
import { azFold } from '../../lib/azNormalize';
import type { Role } from './api';
import { KINDS, canEdit } from './model';

export interface Command {
  id: string;
  /** Path after /cms/. */
  to: string;
  label: string;
  /** Other words an editor may type. */
  words: string;
}

type T = (key: MessageKey) => string;

/** Actions of the command palette: a new material of each kind the role may
 * edit («Yeni şeir») and the upload («Fayl yüklə»). */
export function commandsFor(role: Role, t: T): Command[] {
  const create = KINDS.filter((k) => canEdit(role, k)).map((k) => ({
    id: `new-${k}`,
    to: `yeni/${k}`,
    label: t('cms.cmd.new').replace('{kind}', lowerFirst(t(`cms.kind.${k}`))),
    words: t('cms.cmd.newWords'),
  }));
  return [...create, { id: 'upload', to: 'yeni/media', label: t('cms.cmd.upload'), words: t('cms.cmd.uploadWords') }];
}

const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase('az') + s.slice(1);

/** Every typed word starts a word of the text; Azerbaijani letters and case
 * do not matter («yeni seir» = «Yeni şeir»). */
export function matches(text: string, query: string): boolean {
  const words = azFold(text).split(/[^\p{L}\p{N}]+/u);
  return azFold(query).split(' ').every((q) => words.some((w) => w.startsWith(q)));
}
