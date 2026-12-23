import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type ItemDoc, type Principal } from './api';
import { DraftStore, type Left } from './draftStore';
import type { Part } from './draft';
import { personName } from './hello';
import { canEdit, READONLY_FIELDS, RICH_FIELDS, type Kind } from './model';
import { usePartLabel } from './msg';
import { useToast } from './toastContext';
import type { Version } from './Versions';

// Changes that could not be saved when the editor closed (a published item,
// no connection, a clash): the editor opens with them again.
const left = new Map<string, Left>();

// Editors that closed and are still saving.
let closing = 0;

const hasLeft = () => left.size > 0 || closing > 0;
window.addEventListener('beforeunload', (e) => {
  if (hasLeft()) e.preventDefault();
});

/** Is it something the editor sees (not updatedAt and the like)? */
const visible = (p: Part) => !(p.startsWith('fields.') && READONLY_FIELDS.has(p.slice(7)));

// The draft of the open item: saves by itself every few seconds, on Ctrl+S,
// when the tab is hidden and when the editor closes.
export function useDraft(doc: ItemDoc, user: Principal, create: boolean) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const partLabel = usePartLabel();
  const url = `/cms/items/${doc.kind}/${encodeURIComponent(doc.id)}`;
  const key = `${doc.kind}/${doc.id}`;

  const rich = RICH_FIELDS[doc.kind as Kind];

  const [store] = useState(() => {
    const parked = left.get(key);
    left.delete(key);
    return new DraftStore(
      doc,
      {
        put: ({ relations, ...body }) =>
          create ? cms<ItemDoc>('POST', `/cms/items/${doc.kind}`, body) : cms<ItemDoc>('PUT', url, { ...body, relations }, { keepalive: body.auto }),
        load: () => cms<ItemDoc>('GET', url),
        lastEditor: async () => (await cms<{ items: Version[] }>('GET', `${url}/versions`)).items[0]?.actorEmail ?? '',
      },
      {
        // A published item is on the site: it changes only when asked to.
        auto: (d) => !create && d.workflow !== 'published' && canEdit(user.role, d.kind),
        quiet: rich ? ['fields.rich', `fields.${rich}`] : [],
        onSaved: (saved) => {
          if (create) {
            void qc.invalidateQueries({ queryKey: ['cms'] });
            void navigate(`${paths.cms()}/material/${saved.kind}/${encodeURIComponent(saved.id)}`, { replace: true });
            return;
          }
          qc.setQueryData(cmsKeys.item(saved.kind, saved.id), saved);
          const others = ['items', 'versions', 'audit', 'dashboard', 'editors'];
          void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'cms' && others.includes(String(q.queryKey[1])) });
        },
        onTaken: (email, parts) => {
          const shown = parts.filter(visible);
          if (shown.length === 0) return;
          const who = !email || email === user.email ? t('cms.clash.elsewhere') : t('cms.clash.who').replace('{name}', personName(email));
          toast({ text: `${who} ${t('cms.clash.taken')} ${shown.map(partLabel).join(', ')}.` });
        },
        onLeft: (x) => {
          if (create) return;
          left.set(key, x);
          toast({ text: t('cms.save.left'), error: true });
        },
      },
      parked,
    );
  });
  const state = useSyncExternalStore(store.subscribe, store.get);

  useEffect(() => {
    store.start();
    return () => {
      closing += 1;
      void store.stop().finally(() => { closing -= 1; });
    };
  }, [store]);
  useEffect(() => { store.receive(doc); }, [store, doc]);

  const save = async () => {
    if (await store.save()) toast({ text: t('cms.saved') });
  };

  useEffect(() => {
    const byKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== 'KeyS') return;
      e.preventDefault();
      if (!create) void store.save().then((ok) => { if (ok) toast({ text: t('cms.saved') }); });
    };
    const hidden = () => {
      const s = store.get();
      if (document.visibilityState === 'hidden' && s.dirty && !create && doc.workflow !== 'published') void store.save(true);
    };
    window.addEventListener('keydown', byKey);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', byKey);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [store, create, doc.workflow, toast, t]);

  const { dirty } = state;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); };
  }, [dirty]);

  return { store, state, save };
}
