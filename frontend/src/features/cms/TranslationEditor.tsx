import { useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { RichNode } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { glossary } from '../../i18n/glossary';
import { azFold } from '../../lib/azNormalize';
import { cms, cmsKeys, type Principal } from './api';
import { errorText } from './errors';
import { when } from './hello';
import { canEdit, canPublish, RICH_FIELDS, LONG_FIELDS, type Kind } from './model';
import { useFieldLabel } from './msg';
import { useToast } from './toastContext';

const RichEditor = lazy(() => import('./rich/RichEditor'));

export type OtherLang = 'en' | 'ru';

export interface Translation {
  lang: OtherLang;
  fields: Record<string, string>;
  rich: Record<string, RichNode> | null;
  status: 'checking' | 'ready';
  stale: boolean;
  actorEmail: string;
  updatedAt: string;
}

interface Answer {
  items: Translation[];
  fields: string[] | null;
}

export type Texts = Pick<Translation, 'fields' | 'rich'>;

/** The texts of an item in English or Russian, each beside the original. */
export function TranslationEditor({ kind, id, lang, user, source, onDirty, onTyped }: {
  kind: string;
  id: string;
  lang: OtherLang;
  user: Principal;
  source: Record<string, unknown>;
  onDirty: (dirty: boolean) => void;
  /** What is typed, for the live preview. */
  onTyped: (t: Texts) => void;
}) {
  const { t } = useI18n();
  const q = useQuery({
    queryKey: cmsKeys.translations(kind, id),
    queryFn: () => cms<Answer>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}/translations`),
    refetchOnWindowFocus: false,
  });
  if (q.isError) return <p className="note pom" role="alert">{errorText(q.error, t)}</p>;
  if (!q.data) return <p role="status">{t('page.loading')}</p>;
  const was = q.data.items.find((x) => x.lang === lang);
  if (!q.data.fields?.length) return <p className="note">{t('cms.tr.none')}</p>;
  return <Form key={`${lang} ${was?.updatedAt ?? ''}`} {...{ kind, id, lang, user, source, onDirty, onTyped, was }} names={q.data.fields} />;
}

function Form({ kind, id, lang, user, source, names, was, onDirty, onTyped }: Omit<Parameters<typeof TranslationEditor>[0], 'user'> & { user: Principal; names: string[]; was?: Translation }) {
  const { t } = useI18n();
  const label = useFieldLabel();
  const qc = useQueryClient();
  const toast = useToast();
  const [texts, setTexts] = useState<Texts>({ fields: was?.fields ?? {}, rich: was?.rich ?? null });
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const may = canEdit(user.role, kind);
  const publish = canPublish(user.role);
  const rich = RICH_FIELDS[kind as Kind];

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => { onTyped(texts); }, [texts, onTyped]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); };
  }, [dirty]);

  const change = (x: Texts) => {
    setTexts(x);
    setDirty(true);
  };
  const save = async (status: Translation['status']) => {
    setBusy(true);
    setFailed('');
    try {
      await cms('PUT', `/cms/items/${kind}/${encodeURIComponent(id)}/translations/${lang}`, { ...texts, status, base: was?.updatedAt ?? null });
      setDirty(false);
      toast({ text: t(status === 'ready' ? 'cms.tr.published' : 'cms.saved') });
      await qc.invalidateQueries({ queryKey: ['cms', 'translations'] });
    } catch (e) {
      setFailed(errorText(e, t));
    } finally {
      setBusy(false);
    }
  };

  const all = names.map((n) => (typeof source[n] === 'string' ? source[n] : '')).join(' ');
  const folded = ` ${azFold(all)} `;
  const terms = Object.values(glossary).filter((g) => new RegExp(`[^\\p{L}]${azFold(g.az.one)}`, 'u').test(folded));
  return (
    <div className="cms-tr">
      <p className="cms-tr-state">
        <span className={`tag ${was?.status ?? 'none'}`}>{t(was ? `cms.tr.${was.status}` : 'cms.tr.missing')}</span>
        {was && ` ${when(was.updatedAt)}`}
      </p>
      {was?.stale && <p className="note">{t('cms.tr.stale')}</p>}
      {kind === 'poem' && <p className="note">{t('cms.tr.poem')}</p>}
      {failed && <p className="note pom" role="alert">{failed}</p>}
      {names.map((n) => {
        const original = typeof source[n] === 'string' ? source[n] : '';
        const long = n === rich || LONG_FIELDS.has(n) || original.length > 90;
        return (
          <div className="cms-tr-row" key={n}>
            <div lang="az">
              <b>{label(n)}</b>
              <p className="original">{original || '—'}</p>
            </div>
            {n === rich ? (
              <Suspense fallback={<p role="status">{t('page.loading')}</p>}>
                <RichEditor
                  label={`${label(n)} (${lang.toUpperCase()})`}
                  doc={texts.rich?.[n]}
                  plain={texts.fields[n] ?? ''}
                  disabled={!may}
                  onChange={(doc, plain) => { change({ fields: { ...texts.fields, [n]: plain }, rich: { ...texts.rich, [n]: doc } }); }}
                />
              </Suspense>
            ) : (
              <label>
                {label(n)} ({lang.toUpperCase()})
                {long ? (
                  <textarea lang={lang} rows={6} disabled={!may} value={texts.fields[n] ?? ''} onChange={(e) => { change({ ...texts, fields: { ...texts.fields, [n]: e.target.value } }); }} />
                ) : (
                  <input lang={lang} disabled={!may} value={texts.fields[n] ?? ''} onChange={(e) => { change({ ...texts, fields: { ...texts.fields, [n]: e.target.value } }); }} />
                )}
              </label>
            )}
          </div>
        );
      })}
      {terms.length > 0 && (
        <dl className="cms-tr-terms" aria-label={t('cms.tr.glossary')}>
          {terms.map((g) => (
            <div key={g.az.one}>
              <dt>{g.az.one}</dt>
              <dd lang={lang}>{g[lang].first ?? g[lang].one}</dd>
            </div>
          ))}
        </dl>
      )}
      {may && (
        <div className="cms-moves">
          <button type="button" className="cms-btn" disabled={busy || !dirty} onClick={() => void save('checking')}>
            {t('cms.tr.save')}
          </button>
          {publish && (
            <button type="button" className="cms-btn next" disabled={busy || (!dirty && was?.status === 'ready' && !was.stale)} onClick={() => void save('ready')}>
              {t('cms.tr.publish')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
