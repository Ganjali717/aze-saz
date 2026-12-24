import { useState, type ReactNode } from 'react';
import { useI18n } from '../../../i18n/context';
import { errorText } from '../errors';
import { personName, when } from '../hello';
import { Choices, Menu } from '../Menu';
import { useToast } from '../toastContext';
import type { SiteDocState } from './useSiteDoc';
import { RotateCcw } from '../../../components/ui/icons';

/** The bar over a document of the site (mockups A10, A20, A21): what is not
 * published yet, the versions, «Önizləmə», «Dərc et». */
export function SiteHead<T>({ state: s, title, note, count, preview, onPreview, blocked, own, children }: {
  state: SiteDocState<T>;
  title: string;
  note?: string;
  /** How many parts differ from the site. */
  count: number;
  preview?: boolean;
  onPreview?: () => void;
  /** Called before publishing; true: something must be filled in first. */
  blocked?: () => boolean;
  /** A page of the owner's own has no built-in look to go back to. */
  own?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [asked, setAsked] = useState<{ text: string; go: () => Promise<boolean>; done: string } | null>(null);
  const publish = async () => {
    if (blocked?.()) return;
    if (await s.publish()) toast({ text: t('cms.site.published') });
  };
  const previous = s.versions.filter((v) => v.n < (s.doc?.published ?? 0)).sort((a, b) => b.n - a.n)[0];
  const choices = [
    ...(previous ? [{ value: 'previous', label: t('cms.site.previous'), icon: RotateCcw }] : []),
    ...(s.changed ? [{ value: 'drop', label: t('cms.site.drop') }] : []),
    ...(!own && s.doc?.published ? [{ value: 'reset', label: t('cms.site.reset') }] : []),
    ...s.versions.map((v) => ({ value: String(v.n), label: `${t('cms.site.version')} ${String(v.n)} · ${when(v.publishedAt)} · ${personName(v.actorEmail)}${v.n === s.doc?.published ? ` · ${t('cms.site.now')}` : ''}` })),
  ];
  const choose = (v: string) => {
    if (v === 'drop') setAsked({ text: t('cms.site.dropAsk'), go: s.drop, done: t('cms.site.dropped') });
    else if (v === 'reset') setAsked({ text: t('cms.site.resetAsk'), go: s.reset, done: t('cms.site.wasReset') });
    else {
      const n = v === 'previous' ? previous?.n : Number(v);
      if (n && n !== s.doc?.published) setAsked({ text: t('cms.site.restoreAsk').replace('{n}', String(n)), go: () => s.restore(n), done: t('cms.site.restored') });
    }
  };
  let status = s.changed ? t('cms.site.unpublished').replace('{n}', String(count)) : t(s.doc?.published ? 'cms.site.same' : 'cms.site.builtin');
  if (s.saving) status = t('cms.save.saving');
  return (
    <header className="cms-site-head">
      <div>
        <p role="status">{status}</p>
        <h1 className="cms-title">{title}</h1>
        {note && <p className="muted">{note}</p>}
      </div>
      <div className="cms-moves">
        {children}
        {choices.length > 0 && (
          <Menu label={t('cms.site.versions')}>
            <Choices options={choices} onChoose={choose} />
          </Menu>
        )}
        {onPreview && (
          <button type="button" className="cms-btn" aria-pressed={preview} onClick={onPreview}>
            {t('cms.preview')}
          </button>
        )}
        <button type="button" className="cms-btn primary" disabled={s.busy || !s.changed || s.clash} onClick={() => void publish()}>
          {t('cms.site.publish')}
        </button>
      </div>
      {s.clash ? (
        <p className="cms-site-msg" role="alert">
          {t('cms.site.clash')}{' '}
          <button type="button" className="cms-btn" onClick={() => void s.reload()}>{t('cms.site.reload')}</button>
        </p>
      ) : (
        s.error !== null && s.error !== undefined && <p className="cms-site-msg" role="alert">{errorText(s.error, t)}</p>
      )}
      {asked && (
        <p className="cms-site-msg" role="alert">
          {asked.text}{' '}
          <button type="button" autoFocus className="cms-btn primary" disabled={s.busy} onClick={() => { void asked.go().then((ok) => { setAsked(null); if (ok) toast({ text: asked.done }); }); }}>
            {t('cms.yes')}
          </button>{' '}
          <button type="button" className="cms-btn" onClick={() => { setAsked(null); }}>{t('cms.cancel')}</button>
        </p>
      )}
    </header>
  );
}
