import { useI18n } from '../../i18n/context';
import type { Workflow } from './api';
import { FLOW } from './model';

// Workflow chips of prototype v2: done / current / ahead.
export function Flow({ state }: { state: Workflow }) {
  const { t } = useI18n();
  if (state === 'archived') {
    return (
      <div className="flow">
        <span className="cur">{t('cms.wf.archived')}</span>
      </div>
    );
  }
  const at = FLOW.indexOf(state);
  return (
    <div className="flow" aria-label={t(`cms.wf.${state}`)}>
      {FLOW.map((f, k) => (
        <span key={f} className={k < at ? 'done' : k === at ? 'cur' : undefined}>
          {t(`cms.wf.${f}`)}
        </span>
      ))}
    </div>
  );
}
