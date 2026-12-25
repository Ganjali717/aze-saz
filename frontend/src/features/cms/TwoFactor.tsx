import { useEffect, useRef, useState, type ReactNode } from 'react';
import { encode } from 'uqr';
import { Icon } from '../../components/ui/Icon';
import { Check, Copy, Download, Smartphone } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';

/** A step with its number, large enough to follow with a phone in the hand. */
export function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="cms-fa-step">
      <h3><span aria-hidden="true">{n}</span>{title}</h3>
      {children}
    </section>
  );
}

/** Three ways to give the key to the app: scan it, type it, or open the app
 * when the CMS is on the same phone. */
export function AppKey({ secret, uri }: { secret: string; uri: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div className="cms-fa-key">
      <Qr text={uri} label={t('cms.join.qr')} />
      <a className="cms-btn cms-fa-open" href={uri}><Icon of={Smartphone} size={16} side="before" />{t('cms.fa.open')}</a>
      <div>
        <p>{t('cms.fa.byHand')}</p>
        <code>{(secret.match(/.{1,4}/g) ?? []).join(' ')}</code>
        <button
          type="button"
          className="cms-btn"
          onClick={() => { void navigator.clipboard.writeText(secret).then(() => { setCopied(true); }, () => { setCopied(false); }); }}
        >
          <Icon of={copied ? Check : Copy} size={16} side="before" />{t('cms.fa.copy')}
        </button>
        <p role="status">{copied === null ? '' : t(copied ? 'cms.fa.copied' : 'cms.fa.copyFailed')}</p>
      </div>
    </div>
  );
}

// Drawn here from the link itself: the secret goes to nobody else. A quiet
// zone of four modules, black on white in every theme, or phones miss it.
function Qr({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: 4 });
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${String(x)} ${String(y)}h1v1h-1z`] : []))).join('');
  return (
    <svg viewBox={`0 0 ${String(size)} ${String(size)}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path d={path} />
    </svg>
  );
}

/** The recovery codes, seen this once. The way on opens after the editor
 * says that they are kept. */
export function RecoveryCodes({ codes, email, next, onNext }: { codes: string[]; email: string; next: string; onNext: () => void }) {
  const { t } = useI18n();
  const [kept, setKept] = useState(false);
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, []);
  const save = () => {
    const url = URL.createObjectURL(new Blob([[t('cms.fa.codes'), email, '', ...codes, '', t('cms.fa.codesNote'), ''].join('\r\n')], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'goycheashig-ehtiyat-kodlari.txt';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="cms-fa-codes">
      <h2 ref={head} tabIndex={-1}>{t('cms.fa.codes')}</h2>
      <p>{email}</p>
      <p>{t('cms.fa.codesNote')}</p>
      <ol>{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="cms-fa-acts">
        <button type="button" className="cms-btn" onClick={save}><Icon of={Download} size={16} side="before" />{t('cms.fa.download')}</button>
        <button type="button" className="cms-btn" onClick={() => { window.print(); }}>{t('cms.fa.print')}</button>
      </div>
      <label className="cms-fa-kept"><input type="checkbox" checked={kept} onChange={(e) => { setKept(e.target.checked); }} />{t('cms.fa.kept')}</label>
      <button type="button" className="cms-btn primary" disabled={!kept} onClick={onNext}>{next}</button>
    </div>
  );
}
