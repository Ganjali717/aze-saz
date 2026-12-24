import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import type { EditorsInfo, ItemSummary, Principal, Workflow } from './api';
import { errorText } from './errors';
import { num, personName } from './hello';
import { Choices, Menu, MenuInput } from './Menu';
import { FLOW, canPublish } from './model';
import { useBulk, type BulkAction, type Failure } from './useBulk';

// The actions for the chosen rows. The server checks every item; a role
// sees only the actions it has at all.
export function BulkBar({ user, items, all, more, onAll, people, onDone, onClear }: { user: Principal; items: readonly ItemSummary[]; /** Everything under this filter, not the rows only. */ all?: { filter: string; total: number }; /** The whole page is chosen, and there are this many in all. */ more?: number; onAll: () => void; people?: EditorsInfo; onDone: (failed: Failure[]) => void; onClear: () => void }) {
  const { t } = useI18n();
  const bulk = useBulk();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: BulkAction, text: (n: string) => string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onDone(await bulk(items, action, text, all?.filter));
    } catch (e) {
      setError(errorText(e, t));
    }
    setBusy(false);
  };
  // Of what is not on the page the tags are not known: they are only added.
  const tagged = (x: string) => !all && items.every((it) => it.tags.includes(x));
  const stages: Workflow[] = canPublish(user.role) ? [...FLOW, 'archived'] : ['draft', 'in_edit', 'in_review'];
  const tags = [...new Set([...(people?.tags ?? []), ...items.flatMap((x) => x.tags)])].sort((a, b) => a.localeCompare(b, 'az'));
  const tagText = (key: 'cms.bulk.tagged' | 'cms.bulk.untagged', tag: string) => (n: string) => t(key).replace('{n}', n).replace('{tag}', tag);
  return (
    <div className="cms-bulk" role="toolbar" aria-label={t('cms.bulk.title')} aria-busy={busy}>
      <b role="status">{all ? t('cms.bulk.allChosen').replace('{n}', num(all.total)) : t('cms.bulk.chosen').replace('{n}', String(items.length))}</b>
      {!all && more !== undefined && (
        <button type="button" className="linkish" onClick={onAll}>{t('cms.bulk.everything').replace('{n}', num(more))}</button>
      )}
      <Menu label={t('cms.filter.workflow')}>
        <Choices
          options={stages.map((w) => ({ value: w, label: t(`cms.wf.${w}`) }))}
          onChoose={(w) => void run({ action: 'workflow', to: w as Workflow }, (n) => t('cms.movedTo').replace(/«\{title\}»/, n).replace('{stage}', t(`cms.wf.${w as Workflow}`)))}
        />
      </Menu>
      <Menu label={t('cms.filter.assignee')}>
        <Choices
          options={[
            { value: user.id, label: t('cms.bulk.toMe') },
            ...(people?.editors ?? []).filter((p) => p.id !== user.id).map((p) => ({ value: p.id, label: personName(p.email) })),
            { value: '', label: t('cms.list.nobody') },
          ]}
          onChoose={(id) => {
            const who = people?.editors.find((p) => p.id === id);
            void run({ action: 'assign', assigneeId: id || null }, (n) => (id ? t('cms.bulk.assigned').replace('{n}', n).replace('{who}', id === user.id ? t('cms.list.you') : personName(who?.email ?? '')) : t('cms.bulk.unassigned').replace('{n}', n)));
          }}
        />
      </Menu>
      <Menu
        label={t('cms.filter.tag')}
        extra={<MenuInput label={t('cms.bulk.newTag')} maxLength={40} onEnter={(tag) => void run({ action: 'tags', add: [tag] }, tagText('cms.bulk.tagged', tag))} />}
      >
        <Choices
          multiple
          options={tags.map((x) => ({ value: x, label: x, on: tagged(x) }))}
          onChoose={(x) => {
            const off = tagged(x);
            void run(off ? { action: 'tags', remove: [x] } : { action: 'tags', add: [x] }, tagText(off ? 'cms.bulk.untagged' : 'cms.bulk.tagged', x));
          }}
        />
      </Menu>
      {canPublish(user.role) && (
        <button type="button" className="cms-btn" disabled={busy} onClick={() => void run({ action: 'trash' }, (n) => t('cms.bulk.trashed').replace('{n}', n))}>
          {t('cms.delete')}
        </button>
      )}
      <button type="button" className="cms-btn plain" onClick={onClear}>
        {t('cms.bulk.clear')}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
