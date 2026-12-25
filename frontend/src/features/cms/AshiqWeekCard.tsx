import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { formatDate } from '../../lib/format';
import { cms, cmsKeys, type AshiqWeekPlan } from './api';
import { errorText } from './errors';
import { ItemPicker } from './ItemPicker';
import { RefChips } from './RefChips';

/** «Həftənin aşığı»: who comes in the next weeks. An editor may give a week
 * to one ashiq or take an ashiq out of the rotation; every change is saved
 * at once. */
export function AshiqWeekCard({ editable }: { editable: boolean }) {
  const { t, tn, lang } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState('');
  const plan = useQuery({ queryKey: cmsKeys.ashiqWeek, queryFn: () => cms<AshiqWeekPlan>('GET', '/cms/ashiq-week') });
  const save = useMutation({
    mutationFn: ({ path, body }: { path: string; body: unknown }) => cms<AshiqWeekPlan>('PUT', `/cms/ashiq-week/${path}`, body),
    onSuccess: (d) => {
      qc.setQueryData(cmsKeys.ashiqWeek, d);
      setOpen('');
    },
  });
  const pin = (week: string, ashiqId: string) => { save.mutate({ path: week, body: { ashiqId } }); };
  const error = plan.error ?? save.error;
  return (
    <section className="cms-side-card form" aria-labelledby="a-hefte" aria-busy={save.isPending || undefined}>
      <h2 id="a-hefte">{t('cms.week.title')}</h2>
      <p className="muted">{t('cms.week.note')}</p>
      {error && <p className="cms-site-msg" role="alert">{errorText(error, t)}</p>}
      {plan.data && (
        <>
          <p>{tn(plan.data.ready, 'cms.week.ready')} · {tn(plan.data.waiting, 'cms.week.waiting')}</p>
          <ul className="cms-weeks">
            {plan.data.weeks.map((w, i) => {
              const from = formatDate(w.week, lang) ?? w.week;
              return (
                <li key={w.week}>
                  <span>
                    <small>{i === 0 ? t('cms.week.now') : from}</small>
                    <b>{w.name || t('cms.week.nobody')}</b>
                    {w.pinned && <em>{t('cms.week.pinned')}</em>}
                  </span>
                  {editable && (
                    <span className="cms-weeks-do">
                      <button type="button" className="cms-btn" aria-expanded={open === w.week} aria-label={`${t('cms.week.pin')}: ${from}`} disabled={save.isPending} onClick={() => { setOpen(open === w.week ? '' : w.week); }}>{t('cms.week.pin')}</button>
                      {w.pinned && <button type="button" className="cms-btn" aria-label={`${t('cms.week.auto')}: ${from}`} disabled={save.isPending} onClick={() => { pin(w.week, ''); }}>{t('cms.week.auto')}</button>}
                    </span>
                  )}
                  {open === w.week && <ItemPicker kind="ashiq" label={t('cms.week.who')} only={(x) => x.workflow === 'published'} onPick={(x) => { pin(w.week, x.id); }} />}
                </li>
              );
            })}
          </ul>
          <RefChips kind="ashiq" label={t('cms.week.excluded')} ids={plan.data.excluded} disabled={!editable || save.isPending} onChange={(ids) => { save.mutate({ path: 'excluded', body: { ids } }); }} />
        </>
      )}
    </section>
  );
}
