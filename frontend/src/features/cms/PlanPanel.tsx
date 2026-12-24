import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemTeam } from './api';
import { errorText } from './errors';
import { personName, when } from './hello';
import { Icon } from '../../components/ui/Icon';
import { Clock } from '../../components/ui/icons';

const two = (n: number) => String(n).padStart(2, '0');
const local = (d: Date) => `${String(d.getFullYear())}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;

/** «Dərc vaxtı»: an approved item goes out by itself at the chosen hour. */
export function PlanPanel({ kind, id, plan }: { kind: string; id: string; plan: ItemTeam['plan'] }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  // Tomorrow at nine: a time to start from.
  const [at, setAt] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return local(d);
  });
  const [failed, setFailed] = useState('');
  const put = async (value: string | null) => {
    setFailed('');
    try {
      await cms('PUT', `/cms/items/${kind}/${encodeURIComponent(id)}/plan`, { at: value });
      await qc.invalidateQueries({ queryKey: cmsKeys.team(kind, id) });
    } catch (e) {
      setFailed(errorText(e, t));
    }
  };
  return (
    <section className="cms-plan" aria-label={t('cms.plan.title')}>
      {plan ? (
        <p>
          <Icon of={Clock} size={16} side="before" />
          {t('cms.plan.set').replace('{when}', when(plan.at)).replace('{who}', personName(plan.email))}
        </p>
      ) : (
        <label>
          {t('cms.plan.title')} <input type="datetime-local" value={at} min={local(new Date())} onChange={(e) => { setAt(e.target.value); }} />
        </label>
      )}
      <button type="button" className="cms-btn" disabled={!plan && !at} onClick={() => void put(plan ? null : new Date(at).toISOString())}>
        {t(plan ? 'cms.plan.cancel' : 'cms.plan.put')}
      </button>
      {failed && <p className="note pom" role="alert">{failed}</p>}
    </section>
  );
}
