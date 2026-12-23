import { useQueryClient } from '@tanstack/react-query';
import { useI18n } from '../../i18n/context';
import { cms, type ItemDoc, type Workflow } from './api';
import type { ToastInput } from './toastContext';

// Moves a material to another stage and returns the message for it. «Geri
// al» is there only when the server lets this role move it straight back.
export function useMove() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const post = async (kind: string, id: string, to: Workflow) => {
    const doc = await cms<ItemDoc>('POST', `/cms/items/${kind}/${encodeURIComponent(id)}/workflow`, { to });
    await qc.invalidateQueries({ queryKey: ['cms'] });
    return doc;
  };
  return async (kind: string, id: string, title: string, from: Workflow, to: Workflow): Promise<ToastInput> => {
    const text = (w: Workflow) => t('cms.movedTo').replace('{title}', title).replace('{stage}', t(`cms.wf.${w}`));
    const doc = await post(kind, id, to);
    if (!doc.nextStates?.includes(from)) return { text: text(to) };
    return {
      text: text(to),
      undo: async () => {
        await post(kind, id, from);
        return text(from);
      },
    };
  };
}
