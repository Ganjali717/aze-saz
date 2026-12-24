import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type EditorsInfo, type ItemTeam, type Note, type Principal } from './api';
import { errorText } from './errors';
import { goTo } from './goTo';
import { ago, personName, when } from './hello';
import { useFieldLabel } from './msg';

const handle = (email: string) => email.split('@')[0] ?? email;

interface Place {
  field: string;
  quote: string;
}

// Where the cursor last stood in the editor, with the selected words.
function usePlace(): Place | null {
  const [place, setPlace] = useState<Place | null>(null);
  useEffect(() => {
    const look = () => {
      const el = document.activeElement;
      const field = el?.closest<HTMLElement>('.cms-editor [data-field]')?.dataset.field;
      if (!el || !field) return;
      const selected = el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')
        ? el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)
        : (document.getSelection()?.toString() ?? '');
      const quote = selected.trim().slice(0, 200);
      setPlace((p) => (p?.field === field && p.quote === quote ? p : { field, quote }));
    };
    document.addEventListener('selectionchange', look);
    document.addEventListener('focusin', look);
    return () => {
      document.removeEventListener('selectionchange', look);
      document.removeEventListener('focusin', look);
    };
  }, []);
  return place;
}

/** Who else has the item open: «Nigar M. də buradadır». */
export function Here({ emails }: { emails: string[] }) {
  const { t } = useI18n();
  if (emails.length === 0) return null;
  return (
    <p className="cms-here" role="status">
      <i className="cms-dot" aria-hidden="true" />
      {t('cms.team.here').replace('{names}', emails.map(personName).join(', '))}
    </p>
  );
}

/** «Şərhlər»: notes of the editors about the item or a place in it. */
export function TeamPanel({ kind, id, user, team }: { kind: string; id: string; user: Principal; team: ItemTeam }) {
  const { t } = useI18n();
  const fieldLabel = useFieldLabel();
  const qc = useQueryClient();
  const place = usePlace();
  const [general, setGeneral] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [replyTo, setReplyTo] = useState('');
  const [failed, setFailed] = useState('');
  const open = team.comments.filter((c) => !c.parentId && !c.resolvedAt);
  const closed = team.comments.filter((c) => !c.parentId && c.resolvedAt);
  const about = general ? null : place;

  const act = async (fn: () => Promise<unknown>) => {
    setFailed('');
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: cmsKeys.team(kind, id) });
      return true;
    } catch (e) {
      setFailed(errorText(e, t));
      return false;
    }
  };
  const send = (body: string, more: { parentId?: string } & Partial<Place>) =>
    act(() => cms('POST', `/cms/items/${kind}/${encodeURIComponent(id)}/comments`, { body, ...more }));

  const one = (c: Note) => (
    <li key={c.id} className={c.resolvedAt ? 'done' : undefined}>
      <p className="who">
        <b title={c.authorEmail}>{personName(c.authorEmail)}</b> · <time dateTime={c.createdAt} title={when(c.createdAt)}>{ago(c.createdAt, new Date()).text}</time>
      </p>
      {c.field && (
        <button type="button" className="linkish" onClick={() => { goTo(c.field); }}>
          {fieldLabel(c.field)}
          {c.quote && <i>«{c.quote}»</i>}
        </button>
      )}
      <p className="body">{c.body}</p>
      <p className="acts">
        {!c.parentId && !c.resolvedAt && (
          <button type="button" className="linkish" aria-expanded={replyTo === c.id} onClick={() => { setReplyTo(replyTo === c.id ? '' : c.id); }}>
            {t('cms.team.reply')}
          </button>
        )}
        {!c.parentId && (
          <button type="button" className="linkish" onClick={() => void act(() => cms('PUT', `/cms/comments/${c.id}`, { resolved: !c.resolvedAt }))}>
            {t(c.resolvedAt ? 'cms.team.reopen' : 'cms.team.resolve')}
          </button>
        )}
        {(c.authorId === user.id || user.role === 'super_admin') && (
          <button
            type="button"
            className="linkish"
            onClick={() => { if (window.confirm(t('cms.team.confirm'))) void act(() => cms('DELETE', `/cms/comments/${c.id}`)); }}
          >
            {t('cms.remove')}
          </button>
        )}
      </p>
      <ul>{team.comments.filter((r) => r.parentId === c.id).map(one)}</ul>
      {replyTo === c.id && (
        <Write
          label={t('cms.team.reply')}
          onSend={async (body) => {
            const ok = await send(body, { parentId: c.id });
            if (ok) setReplyTo('');
            return ok;
          }}
        />
      )}
    </li>
  );

  return (
    <section className="cms-team panel" aria-label={t('cms.team.title')}>
      <h3>
        {t('cms.team.title')} {open.length > 0 && <span className="tag">{open.length}</span>}
      </h3>
      {failed && <p className="note pom" role="alert">{failed}</p>}
      <ul>{open.map(one)}</ul>
      {about && (
        <p className="about">
          {t('cms.team.about')} <b>{fieldLabel(about.field)}</b>
          {about.quote && <i>«{about.quote}»</i>}{' '}
          <button type="button" className="linkish" onClick={() => { setGeneral(true); }}>
            {t('cms.team.general')}
          </button>
        </p>
      )}
      <Write
        label={t('cms.team.write')}
        onSend={async (body) => {
          const ok = await send(body, about ?? {});
          if (ok) setGeneral(false);
          return ok;
        }}
      />
      {closed.length > 0 && (
        <button type="button" className="linkish" aria-expanded={showClosed} onClick={() => { setShowClosed(!showClosed); }}>
          {t('cms.team.closed').replace('{n}', String(closed.length))}
        </button>
      )}
      {showClosed && <ul>{closed.map(one)}</ul>}
    </section>
  );
}

// A text with «@» names: the colleagues are offered while the name is typed.
function Write({ label, onSend }: { label: string; onSend: (body: string) => Promise<boolean> }) {
  const { t } = useI18n();
  const box = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const people = useQuery({ queryKey: cmsKeys.editors, queryFn: () => cms<EditorsInfo>('GET', '/cms/editors'), staleTime: 60_000 });
  const typing = /(?:^|\s)@([A-Za-z0-9._-]*)$/.exec(text)?.[1]?.toLowerCase();
  const offered = typing === undefined ? [] : (people.data?.editors ?? []).filter((p) => handle(p.email).toLowerCase().startsWith(typing) && handle(p.email).toLowerCase() !== typing).slice(0, 5);
  const go = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await onSend(text)) setText('');
    setBusy(false);
  };
  // Not a form of its own: the editor is one already.
  return (
    <div className="cms-write">
      <textarea
        ref={box}
        rows={2}
        aria-label={label}
        placeholder={t('cms.team.hint')}
        maxLength={2000}
        value={text}
        onChange={(e) => { setText(e.target.value); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            void go();
          }
        }}
      />
      {offered.length > 0 && (
        <ul className="names" aria-label={t('cms.team.names')}>
          {offered.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setText(text.replace(/@[A-Za-z0-9._-]*$/, `@${handle(p.email)} `));
                  box.current?.focus();
                }}
              >
                @{handle(p.email)}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="cms-btn" disabled={busy || !text.trim()} onClick={() => void go()}>
        {t('cms.team.send')}
      </button>
    </div>
  );
}
