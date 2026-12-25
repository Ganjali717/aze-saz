import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n/context';
import { Avatar } from './Avatar';
import { cms, type Principal, type Role } from './api';
import { errorText } from './errors';
import { ago, when } from './hello';
import { QueryError } from './QueryError';
import { square } from './square';
import { useToast } from './toastContext';
import { RecoveryCodes } from './TwoFactor';
import { Icon } from '../../components/ui/Icon';
import { Check } from '../../components/ui/icons';

interface Me {
  name: string;
  email: string;
  role: Role;
  avatar: boolean;
  recoveryLeft: number;
  sessions: { id: string; agent: string; createdAt: string; lastSeenAt: string; current: boolean }[];
}
const KEY = ['cms', 'me'] as const;

/** «Profilim» (mockup A18). */
export function ProfilePage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const q = useQuery({ queryKey: KEY, queryFn: () => cms<Me>('GET', '/cms/me') });
  return (
    <>
      <h1 className="cms-title">{t('cms.me.title')}</h1>
      <QueryError error={q.error} />
      {q.data && (
        <div className="cms-me-grid">
          <div>
            <Personal me={q.data} id={user.id} />
            <Password />
          </div>
          <div>
            <section className="cms-side-card">
              <h2>{t('cms.me.twoFactor')}</h2>
              <p className="cms-me-on"><Icon of={Check} size={16} side="before" />{t('cms.me.twoFactorOn')}</p>
              <p className="muted">{t('cms.me.twoFactorNote')}</p>
              <Recovery me={q.data} />
            </section>
            <Devices me={q.data} />
          </div>
        </div>
      )}
    </>
  );
}

function useAct() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState('');
  const act = async (f: () => Promise<unknown>, done: string) => {
    setError('');
    try {
      await f();
      await Promise.all([qc.invalidateQueries({ queryKey: KEY }), qc.invalidateQueries({ queryKey: ['cms', 'editors'] })]);
      toast({ text: done });
      return true;
    } catch (e) {
      setError(errorText(e, t));
      return false;
    }
  };
  return { act, error };
}

function Personal({ me, id }: { me: Me; id: string }) {
  const { t } = useI18n();
  const { act, error } = useAct();
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? me.name;
  const [version, setVersion] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const upload = async (f: File | undefined) => {
    if (!f) return;
    if (await act(async () => { await cms('PUT', '/cms/me/avatar', await square(f, 256)); }, t('cms.me.pictureSaved'))) setVersion(String(Date.now()));
  };
  return (
    <form className="cms-side-card form" onSubmit={(e) => { e.preventDefault(); void act(() => cms('PUT', '/cms/me', { name }), t('cms.saved')).then((ok) => { if (ok) setTyped(null); }); }}>
      <h2>{t('cms.me.personal')}</h2>
      <div className="cms-me-picture">
        <Avatar id={id} email={me.email} name={me.name} picture={me.avatar} version={version} />
        <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label={t('cms.me.picture')} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="cms-btn" onClick={() => file.current?.click()}>{t('cms.me.changePicture')}</button>
        {me.avatar && <button type="button" className="cms-btn plain" onClick={() => void act(() => cms('DELETE', '/cms/me/avatar'), t('cms.me.pictureGone'))}>{t('cms.remove')}</button>}
      </div>
      <div className="cms-two">
        <label>
          {t('cms.team.name')}
          <input value={name} maxLength={80} autoComplete="name" onChange={(e) => { setTyped(e.target.value); }} />
        </label>
        <label>
          {t('cms.login.email')}
          <input value={me.email} readOnly aria-describedby="me-email" />
          <small id="me-email">{t(`cms.role.${me.role}`)}</small>
        </label>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="cms-btn" disabled={name.trim() === me.name}>{t('cms.save')}</button>
    </form>
  );
}

/** How many recovery codes are left, and new ones for a code of the app. */
function Recovery({ me }: { me: Me }) {
  const { t, tn } = useI18n();
  const { act, error } = useAct();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  if (codes.length > 0) return <RecoveryCodes codes={codes} email={me.email} next={t('cms.fa.ready')} onNext={() => { setCodes([]); setOpen(false); }} />;
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void act(async () => { setCodes((await cms<{ recoveryCodes: string[] }>('POST', '/cms/me/recovery', { code })).recoveryCodes); setCode(''); }, t('cms.fa.renewed')); }}>
      <p className={me.recoveryLeft < 3 ? 'cms-missing' : undefined}>{tn(me.recoveryLeft, 'cms.fa.left')}</p>
      {open && (
        <label>
          {t('cms.fa.renewCode')}
          <input autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={code} onChange={(e) => { setCode(e.target.value); }} />
        </label>
      )}
      {error && <p className="err" role="alert">{error}</p>}
      {open ? <button className="cms-btn">{t('cms.fa.renew')}</button> : <button type="button" className="cms-btn" onClick={() => { setOpen(true); }}>{t('cms.fa.renew')}</button>}
    </form>
  );
}

function Password() {
  const { t } = useI18n();
  const { act, error } = useAct();
  const [old, setOld] = useState('');
  const [next, setNext] = useState('');
  return (
    <form
      className="cms-side-card form"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => cms('POST', '/cms/me/password', { old, new: next }), t('cms.me.passwordChanged')).then((ok) => { if (ok) { setOld(''); setNext(''); } });
      }}
    >
      <h2>{t('cms.login.password')}</h2>
      <div className="cms-two">
        <label>
          {t('cms.me.old')}
          <input type="password" required autoComplete="current-password" maxLength={256} value={old} onChange={(e) => { setOld(e.target.value); }} />
        </label>
        <label>
          {t('cms.me.new')}
          <input type="password" required autoComplete="new-password" minLength={12} maxLength={256} aria-describedby="me-pw" value={next} onChange={(e) => { setNext(e.target.value); }} />
          <small id="me-pw">{t('cms.me.min')}</small>
        </label>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="cms-btn dark">{t('cms.me.change')}</button>
    </form>
  );
}

function Devices({ me }: { me: Me }) {
  const { t } = useI18n();
  const { act, error } = useAct();
  return (
    <section className="cms-side-card">
      <h2>{t('cms.me.devices')}</h2>
      <ul className="cms-devices">
        {me.sessions.map((s) => (
          <li key={s.id}>
            <span>
              <b>{s.agent || t('cms.me.unknown')}</b> — {s.current ? t('cms.me.thisDevice') : <time dateTime={s.lastSeenAt} title={when(s.lastSeenAt)}>{ago(s.lastSeenAt, new Date()).text}</time>}
            </span>
            {!s.current && (
              <button type="button" className="cms-btn plain" aria-label={`${t('cms.logout')}: ${s.agent || t('cms.me.unknown')}`} onClick={() => void act(() => cms('DELETE', `/cms/me/sessions/${s.id}`), t('cms.me.ended'))}>
                {t('cms.logout')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p className="err" role="alert">{error}</p>}
    </section>
  );
}
