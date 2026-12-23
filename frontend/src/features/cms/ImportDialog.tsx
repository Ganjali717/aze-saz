import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/client';
import { FileDrop } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import { azFold } from '../../lib/azNormalize';
import { sendCsv, type ImportRow } from './csv';
import { errorText } from './errors';
import { KINDS, canEdit } from './model';
import { useFieldLabel, useLabel } from './msg';
import type { Principal } from './api';

const PART = 50; // rows in one request, so the progress moves
const SHOWN = 300;
type Status = ImportRow['status'];
const STATES: readonly Status[] = ['create', 'update', 'error', 'same'];

// Import from CSV: choose a file, see what every row does, apply, read the
// report. Nothing is written before «Tətbiq et».
export function ImportDialog({ user, kind, onClose }: { user: Principal; kind: string; onClose: () => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const field = useFieldLabel();
  const qc = useQueryClient();
  const box = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [only, setOnly] = useState<Status | ''>('');
  const [step, setStep] = useState<'choose' | 'reading' | 'preview' | 'applying' | 'done'>('choose');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [sample, setSample] = useState(kind || (user.role === 'media_archivist' ? 'media' : 'ashiq'));
  useEffect(() => {
    const d = box.current;
    if (d && !d.open) d.showModal();
  }, []);
  const read = async (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setError('');
    setOnly('');
    setStep('reading');
    try {
      const r = await sendCsv(f);
      setRows(r.rows);
      setStep('preview');
    } catch (e) {
      setError(errorText(e, t));
      setRows(null);
      setStep('choose');
    }
  };
  const n = (s: Status) => rows?.filter((r) => r.status === s).length ?? 0;
  const work = n('create') + n('update');
  const apply = async () => {
    if (!file || !rows) return;
    setStep('applying');
    setProgress(0);
    const report: ImportRow[] = [];
    try {
      for (let at = 0; at < rows.length; at += PART) {
        report.push(...(await sendCsv(file, at, at + PART)).rows);
        setProgress(Math.min(at + PART, rows.length));
      }
    } catch (e) {
      // What was written before the fault stays; the rest is not lost.
      setError(errorText(e, t));
    }
    setRows([...report, ...rows.slice(report.length).map((r): ImportRow => ({ ...r, status: 'error', code: 'internal', changes: [] }))]);
    setOnly('');
    setStep('done');
    await qc.invalidateQueries({ queryKey: ['cms'] });
  };
  const why = (r: ImportRow) => (r.status === 'error' ? errorText(new ApiError(422, r.code ?? '', r.message ?? ''), t) : r.changes.map(field).join(', '));
  const saveErrors = () => {
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const text = ['line;kind;id;error', ...(rows ?? []).filter((r) => r.status === 'error').map((r) => [String(r.line), r.kind, q(r.id), q(why(r))].join(';'))].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: 'text/csv' }));
    a.download = 'xetalar.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const shown = (rows ?? []).filter((r) => !only || r.status === only);
  const busy = step === 'reading' || step === 'applying';
  return (
    <dialog ref={box} className="cms-import" aria-labelledby="cms-import-title" onClose={onClose} onCancel={(e) => { if (step === 'applying') e.preventDefault(); }}>
      <h2 id="cms-import-title">{t('cms.csv.dialog')}</h2>
      {(step === 'choose' || step === 'reading') && (
        <>
          <p>{t('cms.csv.note')}</p>
          <div className="cms-import-row">
            <select className="sel" aria-label={t('cms.csv.templateKind')} value={sample} onChange={(e) => { setSample(e.target.value); }}>
              {KINDS.filter((k) => canEdit(user.role, k)).map((k) => (
                <option key={k} value={k}>
                  {lbl(`cms.kind.${k}`, k)}
                </option>
              ))}
            </select>
            <a className="cms-btn" href={`/api/v1/cms/export?template=1&kind=${sample}`} download={`numune-${azFold(sample)}.csv`}>
              {t('cms.csv.template')}
            </a>
          </div>
        </>
      )}
      {error && <p className="note pom" role="alert">{error}</p>}
      {step !== 'applying' && step !== 'done' && (
        <FileDrop
          accept=".csv,text/csv"
          types="CSV"
          maxSize={5 * 2 ** 20}
          disabled={busy}
          files={file ? [{ id: 'csv', name: file.name, size: file.size, status: step === 'reading' ? 'checking' : error ? 'error' : 'ready' }] : []}
          onFiles={(fs) => void read(fs[0])}
          onRemove={() => {
            setFile(null);
            setRows(null);
            setError('');
            setStep('choose');
          }}
        />
      )}
      <p role="status">
        {step === 'reading' && t('cms.csv.reading')}
        {step === 'applying' && t('cms.csv.progress').replace('{n}', String(progress)).replace('{total}', String(rows?.length ?? 0))}
        {step === 'preview' && work === 0 && t('cms.csv.nothing')}
        {step === 'done' && t('cms.csv.done').replace('{n}', String(work)).replace('{bad}', String(n('error')))}
      </p>
      {step === 'applying' && <progress max={rows?.length} value={progress} aria-label={t('cms.csv.dialog')} />}
      {(step === 'preview' || step === 'done') && rows && (
        <>
          <div className="cms-pills" role="group" aria-label={t('cms.csv.what')}>
            <button type="button" className="cms-pill" aria-pressed={only === ''} onClick={() => { setOnly(''); }}>
              {t('cms.csv.all')} {rows.length}
            </button>
            {STATES.map((s) => (
              <button key={s} type="button" className="cms-pill" aria-pressed={only === s} onClick={() => { setOnly(s); }}>
                {t(`cms.csv.${s}`)} {n(s)}
              </button>
            ))}
          </div>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={t('cms.csv.dialog')}>
            <table className="t">
              <thead>
                <tr>
                  <th scope="col">{t('cms.csv.line')}</th>
                  <th scope="col">{t('cms.col.material')}</th>
                  <th scope="col">{t('cms.filter.kind')}</th>
                  <th scope="col">{t('cms.csv.what')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, SHOWN).map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <td>{r.title || r.id || '—'}</td>
                    <td>{lbl(`cms.kind.${r.kind}`, r.kind)}</td>
                    <td>
                      <span className={`cms-status csv-${r.status}`}>{t(`cms.csv.${r.status}`)}</span> {why(r)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.length > SHOWN && <p className="muted">{t('cms.csv.first').replace('{n}', String(SHOWN))}</p>}
        </>
      )}
      <div className="cms-import-row end">
        {(step === 'preview' || step === 'done') && n('error') > 0 && (
          <button type="button" className="cms-btn" onClick={saveErrors}>
            {t('cms.csv.errors')}
          </button>
        )}
        <button type="button" className="cms-btn" disabled={step === 'applying'} onClick={() => { box.current?.close(); }}>
          {t('cms.csv.close')}
        </button>
        {step === 'preview' && work > 0 && (
          <button type="button" className="cms-btn primary" onClick={() => void apply()}>
            {t('cms.csv.apply').replace('{n}', String(work))}
          </button>
        )}
      </div>
    </dialog>
  );
}
