import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import { Icon } from './Icon';
import { Check } from './icons';

/** Copies a text, or with `link` the address of the page; says how it went
 * on the button itself and to screen readers. */
export function CopyButton({ text, link = false, label }: { text?: string; link?: boolean; label: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<'' | 'ok' | 'bad'>('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ? window.location.href : (text ?? ''));
      setState('ok');
    } catch {
      setState('bad'); // an old browser or no permission
    }
    window.setTimeout(() => { setState(''); }, 2500);
  };
  return (
    <button type="button" className="btn light" onClick={() => void copy()}>
      <span aria-live="polite">{state === 'ok' ? <><Icon of={Check} size={16} side="before" />{t('common.copied')}</> : state === 'bad' ? t('common.copyFailed') : label}</span>
    </button>
  );
}
