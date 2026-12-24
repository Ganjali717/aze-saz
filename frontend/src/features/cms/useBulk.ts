import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../../api/client';
import { useI18n } from '../../i18n/context';
import { cms, type ItemSummary, type Workflow } from './api';
import { errorText } from './errors';
import { useToast } from './toastContext';

export interface Ref {
  kind: string;
  id: string;
}

export type BulkAction =
  | { action: 'workflow'; to: Workflow }
  | { action: 'assign'; assigneeId: string | null }
  | { action: 'tags'; add?: string[]; remove?: string[]; set?: string[] }
  | { action: 'trash' }
  | { action: 'restore' };

interface Done extends Ref {
  workflow: Workflow;
  assigneeId: string | null;
  tags: string[];
}

interface Result {
  done: Done[];
  failed: (Ref & { title: string; code: string; message: string })[];
  undo: boolean;
  rest?: Ref[];
}

export interface Failure extends Ref {
  title: string;
  why: string;
}

const CHUNK = 200; // backend cms.MaxBulk

/** What an action takes: chosen rows, or everything under a filter of the
 * list (or of the media library), as in the query of its request. */
export type Target = readonly Ref[] | { filter: string } | { library: string };

// Not «'filter' in target»: an array has a filter too.
const isList = (x: Target): x is readonly Ref[] => Array.isArray(x);

export async function send(target: Target, action: BulkAction): Promise<Result> {
  const all: Result = { done: [], failed: [], undo: true };
  let left: readonly Ref[] = isList(target) ? target : [];
  // The server names the rest of a filter in its first answer: the set stays
  // the same while the change itself takes items out of the filter.
  let filter: object | undefined = isList(target) ? undefined : target;
  while (filter || left.length > 0) {
    const r = await cms<Result>('POST', '/cms/bulk', { ...action, ...(filter ?? { refs: left.slice(0, CHUNK).map(({ kind, id }) => ({ kind, id })) }) });
    left = filter ? (r.rest ?? []) : left.slice(CHUNK);
    filter = undefined;
    all.done.push(...r.done);
    all.failed.push(...r.failed);
    // A part where nothing changed has nothing to take back.
    if (r.done.length > 0) all.undo &&= r.undo;
  }
  all.undo &&= all.done.length > 0;
  return all;
}

/** The requests that bring the items back to how they were. */
export function reverse(done: readonly Done[], action: BulkAction): { refs: Ref[]; action: BulkAction }[] {
  if (action.action === 'trash') return [{ refs: [...done], action: { action: 'restore' } }];
  const groups = new Map<string, { refs: Ref[]; action: BulkAction }>();
  for (const d of done) {
    const back: BulkAction =
      action.action === 'workflow' ? { action: 'workflow', to: d.workflow } : action.action === 'assign' ? { action: 'assign', assigneeId: d.assigneeId } : { action: 'tags', set: d.tags };
    const key = JSON.stringify(back);
    const g = groups.get(key) ?? { refs: [], action: back };
    g.refs.push(d);
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** Runs an action on the chosen items, shows the message with «Geri al» and
 * returns what did not change, with the reason in words. */
export function useBulk() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  return async (items: readonly ItemSummary[], action: BulkAction, text: (n: string) => string, filter?: string): Promise<Failure[]> => {
    const res = await send(filter === undefined ? items : { filter }, action);
    // Not awaited: the choice is cleared at once, not after the list has come
    // again, when somebody may have chosen the next items already.
    void qc.invalidateQueries({ queryKey: ['cms'] });
    const [only] = res.done;
    if (res.done.length > 0) {
      const one = res.done.length === 1 && items.find((x) => x.kind === only?.kind && x.id === only.id);
      toast({
        text: text(one ? `«${one.title || one.slug}»` : t('cms.list.count').replace('{n}', String(res.done.length))),
        undo: res.undo
          ? async () => {
              let left = 0;
              for (const g of reverse(res.done, action)) left += (await send(g.refs, g.action)).failed.length;
              await qc.invalidateQueries({ queryKey: ['cms'] });
              return left ? t('cms.bulk.undonePart').replace('{n}', String(left)) : t('cms.bulk.undone');
            }
          : undefined,
      });
    } else if (res.failed.length === 0) toast({ text: t('cms.bulk.same') });
    return res.failed.map((f) => ({ kind: f.kind, id: f.id, title: f.title, why: errorText(new ApiError(422, f.code, f.message), t) }));
  };
}
