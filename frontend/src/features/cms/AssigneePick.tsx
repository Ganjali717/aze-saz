import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type EditorsInfo, type Person } from './api';
import { errorText } from './errors';
import { personName } from './hello';

interface BulkAnswer {
  failed: { message: string }[];
}

/** «Məsul»: the editor who takes care of the item. Saved at once. */
export function AssigneePick({ kind, id, value, disabled }: { kind: string; id: string; value: Person | null; disabled: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [failed, setFailed] = useState('');
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  const list = people.data?.editors ?? [];
  const give = async (to: string) => {
    setFailed('');
    try {
      const res = await cms<BulkAnswer>('POST', '/cms/bulk', { refs: [{ kind, id }], action: 'assign', assigneeId: to || null });
      if (res.failed.length > 0) setFailed(t('cms.err.forbidden'));
      await Promise.all([qc.invalidateQueries({ queryKey: cmsKeys.item(kind, id) }), qc.invalidateQueries({ queryKey: ['cms', 'items'] })]);
    } catch (e) {
      setFailed(errorText(e, t));
    }
  };
  return (
    <label>
      {t('cms.filter.assignee')}
      <select className="sel" value={value?.id ?? ''} disabled={disabled} onChange={(e) => void give(e.target.value)}>
        <option value="">—</option>
        {value && !list.some((p) => p.id === value.id) && <option value={value.id}>{personName(value.email)}</option>}
        {list.map((p) => (
          <option key={p.id} value={p.id}>
            {personName(p.email)}
          </option>
        ))}
      </select>
      {failed && <span className="cms-save bad" role="alert">{failed}</span>}
    </label>
  );
}
