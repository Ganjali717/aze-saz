import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop, type FileEntry } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { Choice, FormError, Honeypot } from './fields';
import { Turnstile } from './Turnstile';
import { field, useSubmit } from './useSubmit';
import './forms.css';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';
import { validityIn } from './validity';

const ACCEPT = 'audio/*,video/mp4,video/webm,image/jpeg,image/png,image/webp,application/pdf,.mp3,.m4a,.wav,.flac,.ogg,.opus,.mp4,.webm,.jpg,.jpeg,.png,.webp,.pdf';
const MAX_FILES = 5;
const MAX_BYTES = 80 * 1024 * 1024; // all together; the server takes 90 MB
const types = ['form.type.audio', 'form.type.video', 'form.type.photo', 'form.type.manuscript', 'form.type.memory', 'form.type.fix'] as const;
const steps = ['form.step1', 'form.step2', 'form.step3'] as const;

interface Draft {
  name: string;
  email: string;
  materialType: string;
  subject: string;
  message: string;
  consent: boolean;
  website: string;
}

/** «Arxivinizdə material var?» (mockup S21) in three steps: the material, a
 * look at what will be sent, and the answer. Files go into the quarantine
 * and are scanned. */
export function SubmitMaterialForm() {
  const { t } = useI18n();
  const s = useSubmit('/submissions');
  const [files, setFiles] = useState<{ entry: FileEntry; file: File }[]>([]);
  const [tooMany, setTooMany] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = s.done ? 2 : draft ? 1 : 0;
  // The heading of the new step gets the focus, so it is read out.
  const go = (d: Draft | null) => {
    setDraft(d);
    requestAnimationFrame(() => title.current?.focus());
  };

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
  const status = (x: Partial<FileEntry>) => { setFiles((l) => l.map((f) => ({ ...f, entry: { ...f.entry, ...x } }))); };
  const send = async () => {
    if (!draft) return;
    const ok = await s.submit({ ...draft }, files.map((x) => x.file), (n) => { status({ status: 'uploading', progress: n }); });
    if (ok) requestAnimationFrame(() => title.current?.focus());
    else status({ status: undefined, progress: undefined });
  };

  return (
    <div className="pform-card pform-card--mid">
      <div className="pform-steps" role="img" aria-label={t('form.stepOf').replace('{n}', String(step + 1)).replace('{all}', String(steps.length))}>
        {steps.map((k, i) => (
          <i key={k} className={i <= step ? 'on' : undefined} />
        ))}
      </div>
      <h2 ref={title} tabIndex={-1}>
        {step + 1}. {t(steps[step])}
      </h2>

      {/* Hidden, not removed: going back keeps what was typed. */}
      <form
        className="pform"
        {...validityIn(t)}
        hidden={step !== 0}
        aria-label={t('top.submit')}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const link = field(f, 'link');
          go({
            name: field(f, 'ad'),
            email: field(f, 'email'),
            materialType: field(f, 'tip'),
            subject: field(f, 'rel'),
            message: [field(f, 'desc'), link].filter(Boolean).join('\n\n'),
            consent: f.get('rights') === 'on',
            website: field(f, 'website'),
          });
        }}
      >
        <Choice name="tip" legend={t('form.type')} options={types} />
        <label>
          {t('form.description')}
          <textarea name="desc" rows={4} required maxLength={4700} placeholder={t('form.descriptionPlaceholder')} />
        </label>
        <div className="form-files">
          <FileDrop accept={ACCEPT} types={t('form.fileTypes')} maxSize={MAX_BYTES} multiple files={files.map((x) => x.entry)} onFiles={add} onRemove={(id) => { setFiles(files.filter((x) => x.entry.id !== id)); }} />
          <p className="muted">{t('form.filesNote')}</p>
          <FormError text={tooMany} />
        </div>
        <label>
          {t('form.link')}
          <input name="link" type="url" inputMode="url" pattern="https://.+" maxLength={250} placeholder="https://youtu.be/…" />
        </label>
        <label>
          {t('form.related')}
          <input name="rel" placeholder={t('form.relatedPlaceholder')} maxLength={200} />
        </label>
        <div className="pform-two">
          <label>
            {t('form.yourName')}
            <input name="ad" required maxLength={120} autoComplete="name" />
          </label>
          <label>
            {t('form.email')}
            <input name="email" type="email" required maxLength={254} autoComplete="email" />
          </label>
        </div>
        <Honeypot />
        <label className="pform-check">
          <input type="checkbox" name="rights" required /> <span>{t('form.rights')}</span>
        </label>
        <button className="btn">{t('form.next')}<Icon of={ArrowRight} size={16} side="after" /></button>
      </form>

      {step === 1 && draft && (
        <form className="pform" aria-label={t('form.step2')} onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <dl className="kv">
            <dt>{t('form.type')}</dt>
            <dd>{draft.materialType}</dd>
            <dt>{t('form.descriptionShort')}</dt>
            <dd className="pform-text">{draft.message}</dd>
            {draft.subject && (
              <>
                <dt>{t('form.related')}</dt>
                <dd>{draft.subject}</dd>
              </>
            )}
            {files.length > 0 && (
              <>
                <dt>{t('form.files')}</dt>
                <dd>
                  {files.map((x) => (
                    <span key={x.entry.id} className="pform-file">
                      {x.entry.name}
                      {x.entry.status === 'uploading' && ` · ${String(Math.round(x.entry.progress ?? 0))}%`}
                    </span>
                  ))}
                </dd>
              </>
            )}
            <dt>{t('form.sender')}</dt>
            <dd>
              {draft.name}, {draft.email}
            </dd>
          </dl>
          <p className="pform-note">
            {t('form.subNote.before')} <b>{t('form.subNote.bold')}</b> {t('form.subNote.after')}
          </p>
          <Turnstile onToken={s.onToken} />
          <FormError text={s.error} />
          <div className="pform-actions">
            <button className="btn" disabled={s.busy || !s.ready}>
              {t('form.send')}<Icon of={ArrowRight} size={16} side="after" />
            </button>
            <button type="button" className="btn light" disabled={s.busy} onClick={() => { go(null); }}>
              {t('form.back')}
            </button>
          </div>
        </form>
      )}

      {step === 2 && (
        <div role="status">
          <p>{t('form.done.subText')}</p>
          <Link className="btn" to={paths.home()}>
            {t('form.done.home')}
          </Link>
        </div>
      )}
    </div>
  );
}
