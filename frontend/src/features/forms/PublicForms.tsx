import { useCallback, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { paths } from '../../app/paths';
import type { MessageKey } from '../../i18n/az';
import { useSite } from '../../api/site';
import { useI18n } from '../../i18n/context';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { sendForm } from './sendForm';
import { Turnstile } from './Turnstile';
import '../cms/cms.css';

// Public forms of prototype v2 (TZ v2 §8, SECURITY.md §5a): «Material təqdim
// et» and «Əlaqə». Turnstile + honeypot + server rate limit; nothing is
// published automatically. Files go into the quarantine and are scanned.
type Kind = 'sub' | 'contact';

const ACCEPT = 'audio/*,video/mp4,video/webm,image/jpeg,image/png,image/webp,application/pdf,.mp3,.m4a,.wav,.flac,.ogg,.opus,.mp4,.webm,.jpg,.jpeg,.png,.webp,.pdf';
const MAX_FILES = 5;
const MAX_BYTES = 80 * 1024 * 1024; // all together; the server takes 90 MB

function useSubmit(kind: Kind) {
  const { t } = useI18n();
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const onToken = useCallback((v: string) => { setToken(v); }, []);
  const submit = async (e: FormEvent<HTMLFormElement>, body: Record<string, unknown>, files: File[] = [], onProgress?: (n: number) => void) => {
    e.preventDefault();
    const form = e.currentTarget;
    setError('');
    setBusy(true);
    try {
      await sendForm(kind === 'sub' ? '/submissions' : '/contact', { ...body, turnstileToken: token }, files, onProgress);
      form.reset();
      setDone(true);
      return true;
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setError(status === 429 ? t('form.error.rate') : status === 400 ? t('form.error.captcha') : status === 422 ? t(files.length > 0 && err instanceof ApiError && err.message.startsWith('file') ? 'form.error.files' : 'form.error.invalid') : status === 413 ? t('form.error.tooBig') : t('form.error.failed'));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { onToken, error, done, setDone, busy, submit, ready: token !== '' };
}

function Done({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <div className="overlay open" role="dialog" aria-modal="true" aria-labelledby="form-done">
      <div className="modal">
        <div className="modal-h">
          <div>
            <div className="eyebrow">{t('form.done.thanks')}</div>
            <h3 id="form-done">{kind === 'sub' ? t('form.done.sub') : t('form.done.contact')}</h3>
          </div>
          <button type="button" className="x" aria-label={t('form.close')} onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-b">
          <p>{kind === 'sub' ? t('form.done.subText') : t('form.done.contactText')}</p>
          <Link className="btn" to={paths.home()}>
            {t('form.done.home')}
          </Link>
        </div>
      </div>
    </div>
  );
}

const field = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};

export function SubmitMaterialForm() {
  const { t } = useI18n();
  const s = useSubmit('sub');
  const [files, setFiles] = useState<{ entry: FileEntry; file: File }[]>([]);
  const [tooMany, setTooMany] = useState('');
  const add = (list: File[]) => {
    const all = [...files, ...list.map((file) => ({ file, entry: { id: `${file.name}-${String(file.size)}-${String(file.lastModified)}`, name: file.name, size: file.size, type: file.type } }))];
    const own = all.filter((x, i) => all.findIndex((y) => y.entry.id === x.entry.id) === i);
    if (own.length > MAX_FILES || own.reduce((n, x) => n + x.file.size, 0) > MAX_BYTES) {
      setTooMany(t('form.error.files'));
      return;
    }
    setTooMany('');
    setFiles(own);
  };
  const progress = (n: number) => { setFiles((l) => l.map((x) => ({ ...x, entry: { ...x.entry, status: 'uploading', progress: n } }))); };
  const types: MessageKey[] = ['form.type.photo', 'form.type.audio', 'form.type.video', 'form.type.manuscript', 'form.type.poem', 'form.type.fix'];
  return (
    <div className="cg">
      <div className="panel">
        <h3>{t('top.submit')}</h3>
        <form
          className="form"
          onSubmit={(e) => {
            const f = new FormData(e.currentTarget);
            void s.submit(e, {
              name: field(f, 'ad'),
              email: field(f, 'email'),
              materialType: field(f, 'tip'),
              subject: field(f, 'rel'),
              message: field(f, 'desc'),
              consent: f.get('rights') === 'on',
              website: field(f, 'website'),
            }, files.map((x) => x.file), progress).then((ok) => { setFiles((l) => (ok ? [] : l.map((x) => ({ ...x, entry: { ...x.entry, status: undefined } })))); });
          }}
        >
          <div className="grid g2">
            <label>
              {t('form.yourName')}
              <input name="ad" required maxLength={120} autoComplete="name" />
            </label>
            <label>
              {t('form.email')}
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
          </div>
          <label>
            {t('form.type')}
            <select name="tip">
              {types.map((k) => (
                <option key={k}>{t(k)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('form.related')}
            <input name="rel" placeholder={t('form.relatedPlaceholder')} maxLength={200} />
          </label>
          <label>
            {t('form.description')}
            <textarea name="desc" rows={4} required maxLength={5000} />
          </label>
          <Honeypot />
          <div className="form-files">
            <FileDrop accept={ACCEPT} types={t('form.fileTypes')} maxSize={MAX_BYTES} multiple disabled={s.busy} files={files.map((x) => x.entry)} onFiles={add} onRemove={(id) => { setFiles(files.filter((x) => x.entry.id !== id)); }} />
            <p className="muted">{t('form.filesNote')}</p>
            {tooMany && <p className="note pom" role="alert">{tooMany}</p>}
          </div>
          <label className="chk">
            <input type="checkbox" name="rights" required /> {t('form.rights')}
          </label>
          <Turnstile onToken={s.onToken} />
          {s.error && (
            <p className="note pom" role="alert">
              {s.error}
            </p>
          )}
          <button className="btn form-send" disabled={s.busy || !s.ready}>
            {t('form.send')}
          </button>
        </form>
      </div>
      <aside>
        <div className="note">
          {t('form.subNote.before')} <b>{t('form.subNote.bold')}</b> {t('form.subNote.after')}
        </div>
        <div className="panel">
          <h4>{t('form.process')}</h4>
          <div className="timeline">
            {(['form.step.sent', 'form.step.moderation', 'form.step.review', 'form.step.published'] as const).map((k) => (
              <div className="tl" key={k}>
                <b>{t(k)}</b>
              </div>
            ))}
          </div>
        </div>
      </aside>
      {s.done && <Done kind="sub" onClose={() => { s.setDone(false); }} />}
    </div>
  );
}

export function ContactForm() {
  const { t } = useI18n();
  const s = useSubmit('contact');
  const topics: MessageKey[] = ['form.topic.general', 'form.topic.science', 'form.topic.legal', 'form.topic.tech'];
  return (
    <div className="cg">
      <div className="panel">
        <h3>{t('form.contactTitle')}</h3>
        <form
          className="form"
          onSubmit={(e) => {
            const f = new FormData(e.currentTarget);
            void s.submit(e, {
              name: field(f, 'ad'),
              email: field(f, 'email'),
              subject: field(f, 'movzu'),
              message: field(f, 'mesaj'),
              consent: f.get('consent') === 'on',
              website: field(f, 'website'),
            });
          }}
        >
          <div className="grid g2">
            <label>
              {t('form.name')}
              <input name="ad" required maxLength={120} autoComplete="name" />
            </label>
            <label>
              {t('form.email')}
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
          </div>
          <label>
            {t('form.topic')}
            <select name="movzu">
              {topics.map((k) => (
                <option key={k}>{t(k)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('form.message')}
            <textarea name="mesaj" rows={5} required maxLength={5000} />
          </label>
          <Honeypot />
          <label className="chk">
            <input type="checkbox" name="consent" required /> {t('form.consent')}
          </label>
          <Turnstile onToken={s.onToken} />
          {s.error && (
            <p className="note pom" role="alert">
              {s.error}
            </p>
          )}
          <button className="btn form-send" disabled={s.busy || !s.ready}>
            {t('form.sendContact')}
          </button>
        </form>
      </div>
      <aside>
        <div className="panel">
          <h4>{t('form.contacts')}</h4>
          <Contacts />
        </div>
      </aside>
      {s.done && <Done kind="contact" onClose={() => { s.setDone(false); }} />}
    </div>
  );
}

// People never see or fill this field; bots that fill every input do.
function Honeypot() {
  return (
    <div className="hp" aria-hidden="true">
      <label>
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

// «Kontaktlar»: values from the CMS settings; «Əlavə olunacaq» until set.
function Contacts() {
  const { t } = useI18n();
  const site = useSite();
  const c = site?.contacts;
  const rows: [MessageKey, string | null | undefined, string | null][] = [
    ['form.contact.email', c?.email, c?.email ? `mailto:${c.email}` : null],
    ['form.contact.phone', c?.phone, c?.phone ? `tel:${c.phone.replace(/[^+0-9]/g, '')}` : null],
    ['form.contact.address', c?.address, null],
  ];
  return (
    <div className="facts facts--one">
      {rows.map(([k, v, href]) => (
        <div className="fact" key={k}>
          <small>{t(k)}</small>
          {v ? href ? <a href={href}>{v}</a> : <span>{v}</span> : <span className="na">{t('form.contact.later')}</span>}
        </div>
      ))}
      {(site?.socials ?? []).map((s) => (
        <div className="fact" key={s.url}>
          <small>{t(`social.${s.network}` as MessageKey)}</small>
          <a href={s.url} rel="noopener me" target="_blank">
            {s.url.replace(/^https:\/\/(www\.)?/, '')}
          </a>
        </div>
      ))}
    </div>
  );
}
