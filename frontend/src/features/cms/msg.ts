import { useCallback } from 'react';
import type { MessageKey } from '../../i18n/az';
import { azCms } from '../../i18n/azCms';
import { useI18n } from '../../i18n/context';

// Message key for a value that comes from the API (a kind, a workflow, an
// audit action): the known key, or null so the caller shows the raw value.
export function msgKey(key: string): MessageKey | null {
  return key in azCms ? (key as MessageKey) : null;
}

// useLabel translates an API value through its message key, falling back to
// the raw value.
export function useLabel() {
  const { t } = useI18n();
  return useCallback((key: string, raw: string) => {
    const m = msgKey(key);
    return m ? t(m) : raw;
  }, [t]);
}

// useFieldLabel: the Azerbaijani label of an item field (cms.f.*); an unknown
// field shows its name split into words, never raw camelCase.
export function useFieldLabel() {
  const lbl = useLabel();
  return (name: string) => lbl(`cms.f.${name}`, name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
}

// usePartLabel: a part of a draft (draft.ts) in words: «Başlıq», «SEO: Təsvir».
export function usePartLabel() {
  const lbl = useLabel();
  const field = useFieldLabel();
  return (part: string) => {
    const [group = '', key = ''] = part.split('.');
    if (group === 'relations' || group === 'incoming') return lbl('cms.relations', part);
    return group === 'seo' ? `SEO: ${lbl(`cms.seo.${key === 'title' ? 'metaTitle' : key}`, key)}` : field(key);
  };
}

// useActionLabel: an audit action ("workflow:in_edit", "version_restored:3")
// in words: «Status dəyişdi → Redaktədə».
export function useActionLabel() {
  const lbl = useLabel();
  return (action: string) => {
    const [base = action, arg] = action.split(':');
    if (base === 'workflow' && arg) return `${lbl('cms.action.workflow', base)} → ${lbl(`cms.wf.${arg}`, arg)}`;
    if (base === 'version_restored' && arg) return `${lbl('cms.action.version_restored', base)} (№${arg})`;
    return lbl(`cms.action.${base}`, base);
  };
}
