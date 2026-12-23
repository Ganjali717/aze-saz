import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/context';
import { fits, sizeText, typeOf } from './fileDropRules';
import './FileDrop.css';

export type FileStatus = 'uploading' | 'checking' | 'ready' | 'error';

/** One chosen file as the page shows it. The page owns the list. */
export interface FileEntry {
  id: string;
  name: string;
  size: number;
  type?: string;
  status?: FileStatus;
  /** 0–100 while uploading. */
  progress?: number;
  /** Why it failed. */
  error?: string;
  /** Where the name leads (the draft made from the file). */
  href?: string;
}

interface Props {
  /** The input's accept list: extensions, MIME types, "audio/*". */
  accept: string;
  /** Allowed types in words: «CSV». The size limit is added to it. */
  types: string;
  maxSize: number;
  multiple?: boolean;
  disabled?: boolean;
  files?: readonly FileEntry[];
  onFiles: (files: File[]) => void;
  onRemove?: (id: string) => void;
}

// The only way to choose a file on the site (EM 23.12): the whole dashed
// zone is the control. The browser's own button is hidden, not removed, so
// Tab, Enter and screen readers work as with any file field.
export function FileDrop({ accept, types, maxSize, multiple = false, disabled = false, files = [], onFiles, onRemove }: Props) {
  const { t } = useI18n();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  // A file dropped beside the zone must not replace the page.
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => { e.preventDefault(); };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);
  const take = (list: FileList | null) => {
    const all = [...(list ?? [])];
    if (all.length === 0 || disabled) return;
    const bad: string[] = [];
    const good = all.filter((f) => {
      if (!fits(f, accept)) bad.push(t('file.wrongType').replace('{name}', f.name).replace('{types}', types));
      else if (f.size > maxSize) bad.push(t('file.tooBig').replace('{name}', f.name).replace('{size}', sizeText(maxSize)));
      else if (f.size === 0) bad.push(t('file.empty').replace('{name}', f.name));
      else return true;
      return false;
    });
    if (!multiple && good.length > 1) bad.push(t('file.onlyOne'));
    setErrors(bad);
    const taken = multiple ? good : good.slice(0, 1);
    if (taken.length > 0) onFiles(taken);
  };
  const onDrag = (e: DragEvent) => {
    e.preventDefault();
    if (!disabled && e.dataTransfer.types.includes('Files')) setOver(true);
  };
  const chosen = files.length > 0;
  return (
    <div className="filedrop-box">
      <div
        className={`filedrop${over ? ' over' : ''}${errors.length ? ' bad' : ''}${disabled ? ' off' : ''}`}
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files);
        }}
      >
        <label className={chosen ? 'filedrop-zone chosen' : 'filedrop-zone'}>
          <input
            ref={input}
            type="file"
            className="sr-only"
            accept={accept}
            multiple={multiple}
            disabled={disabled}
            aria-labelledby={`${id}-text`}
            aria-describedby={`${id}-hint${errors.length ? ` ${id}-errors` : ''}`}
            aria-invalid={errors.length > 0 || undefined}
            onChange={(e) => {
              take(e.target.files);
              // The same file can be chosen again.
              e.target.value = '';
            }}
          />
          <span className="filedrop-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V5M7 10l5-5 5 5M5 19h14" />
            </svg>
          </span>
          <span className="filedrop-text">
            <b id={`${id}-text`}>{t(over ? 'file.release' : multiple ? 'file.dropMany' : 'file.drop')}</b>
            <small id={`${id}-hint`}>
              {types} · {t('file.upTo').replace('{size}', sizeText(maxSize))}
            </small>
          </span>
          <span className={chosen ? 'filedrop-again' : 'filedrop-button'} aria-hidden="true">
            {t(chosen ? (multiple ? 'file.more' : 'file.other') : 'file.choose')}
          </span>
        </label>
        {chosen && (
          <ul className="filedrop-files">
            {files.map((f) => (
              <Chip
                key={f.id}
                file={f}
                onRemove={onRemove && (() => {
                  onRemove(f.id);
                  input.current?.focus();
                })}
              />
            ))}
          </ul>
        )}
      </div>
      {errors.length > 0 && (
        <div id={`${id}-errors`} className="filedrop-errors" role="alert">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
    </div>
  );
}

const ICONS = {
  audio: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  video: 'M4 6h11v12H4zM15 10l5-3v10l-5-3z',
  image: 'M4 5h16v14H4zM20 16l-5-5-8 8M9 9.5h.01',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
};

function Chip({ file, onRemove }: { file: FileEntry; onRemove?: () => void }) {
  const { t } = useI18n();
  const { status, progress = 0 } = file;
  return (
    <li className={status === 'error' ? 'filedrop-chip bad' : 'filedrop-chip'}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d={ICONS[typeOf(file)]} />
      </svg>
      <span className="filedrop-name" title={file.name}>
        {file.href ? <Link to={file.href}>{file.name}</Link> : file.name}
      </span>
      <span className="filedrop-size">{sizeText(file.size)}</span>
      {status && (
        <span className={`filedrop-status ${status}`} role="status">
          {status === 'uploading' ? `${String(Math.round(progress))}%` : `${t(`file.${status}`)}${file.error ? `: ${file.error}` : ''}`}
        </span>
      )}
      {onRemove && (
        <button type="button" aria-label={t('file.remove').replace('{name}', file.name)} onClick={onRemove}>
          ✕
        </button>
      )}
      {status === 'uploading' && <progress max={100} value={progress} aria-label={file.name} />}
    </li>
  );
}
