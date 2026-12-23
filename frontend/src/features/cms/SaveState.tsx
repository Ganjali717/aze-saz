import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import type { Principal } from './api';
import { draftOf, valueOf, type Draft } from './draft';
import type { Clash, DraftState } from './draftStore';
import { errorText } from './errors';
import { personName } from './hello';
import { usePartLabel } from './msg';

/** «✓ Yadda saxlanıldı» of mockup V2Redaktor, and what else can happen. */
export function SaveStatus({ state, published }: { state: DraftState; published: boolean }) {
  const { t } = useI18n();
  let kind = 'ok';
  let text = `✓ ${t('cms.save.done')}`;
  if (state.clash) [kind, text] = ['bad', t('cms.save.clash')];
  else if (state.status === 'saving') [kind, text] = ['wait', t('cms.save.saving')];
  else if (state.error?.auto) [kind, text] = ['bad', `${t('cms.save.failed')} ${errorText(state.error.err, t)}`];
  else if (state.dirty) [kind, text] = ['wait', t(published ? 'cms.save.published' : 'cms.save.dirty')];
  return (
    <p className={`cms-save ${kind}`} role="status">
      {text}
    </p>
  );
}

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—';
  return typeof v === 'string' ? v : JSON.stringify(v, null, 1);
};

/** The same field was changed by two people: nobody's text is lost unasked. */
export function ClashPanel({ clash, mine, user, onSettle }: { clash: Clash; mine: Draft; user: Principal; onSettle: (whose: 'mine' | 'theirs') => void }) {
  const { t } = useI18n();
  const label = usePartLabel();
  const [open, setOpen] = useState(false);
  const own = !clash.email || clash.email === user.email;
  const name = own ? t('cms.clash.other') : personName(clash.email);
  const theirs = draftOf(clash.theirs);
  return (
    <section className="cms-clash" aria-label={t('cms.save.clash')}>
      <div role="alert">
        <p>
          <b>{own ? t('cms.clash.elsewhere') : t('cms.clash.who').replace('{name}', name)}</b> {t('cms.clash.same')} {clash.parts.map(label).join(', ')}.
        </p>
        <p>{t('cms.clash.note')}</p>
      </div>
      <div className="cms-clash-acts">
        <button type="button" className="cms-btn primary" aria-expanded={open} onClick={() => { setOpen(!open); }}>
          {t('cms.clash.compare')}
        </button>
        <button type="button" className="cms-btn" onClick={() => { onSettle('theirs'); }}>
          {t('cms.clash.theirs')}
        </button>
        <button type="button" className="cms-btn" onClick={() => { onSettle('mine'); }}>
          {t('cms.clash.mine')}
        </button>
      </div>
      {open && (
        <dl className="cms-clash-parts">
          {clash.parts.map((p) => (
            <div key={p}>
              <dt>{label(p)}</dt>
              <dd>
                <b>{name}</b>
                <div>{show(valueOf(theirs, p))}</div>
              </dd>
              <dd>
                <b>{t('cms.clash.you')}</b>
                <div>{show(valueOf(mine, p))}</div>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
