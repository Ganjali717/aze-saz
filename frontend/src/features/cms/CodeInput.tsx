import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { useI18n } from '../../i18n/context';

export const CODE_LENGTH = 6;

interface Props {
  /** Always CODE_LENGTH entries, '' for an empty box. */
  digits: string[];
  onChange: (digits: string[]) => void;
  invalid: boolean;
  /** Other fields come first: the boxes do not take the focus. */
  quiet?: boolean;
}

// Six boxes for the authenticator code (mockup A01). Typing moves on,
// Backspace goes back, the arrows move, and a whole code can be pasted or
// filled in by the phone (one-time-code) into any box.
export function CodeInput({ digits, onChange, invalid, quiet = false }: Props) {
  const { t } = useI18n();
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (i: number) => {
    const el = boxes.current[Math.max(0, Math.min(i, CODE_LENGTH - 1))];
    el?.focus();
    el?.select();
  };
  const put = (at: number, text: string) => {
    const got = text.replace(/\D/g, '').slice(0, CODE_LENGTH);
    if (!got) return;
    // A whole code replaces everything, whichever box it came into.
    const from = got.length === CODE_LENGTH ? 0 : at;
    const next = [...digits];
    for (let k = 0; k < got.length && from + k < CODE_LENGTH; k++) next[from + k] = got.charAt(k);
    onChange(next);
    focus(from + got.length);
  };
  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const at = digits[i] ? i : i - 1;
      if (at < 0) return;
      const next = [...digits];
      next[at] = '';
      onChange(next);
      focus(at);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      focus(i + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  };
  const onPaste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    put(i, e.clipboardData.getData('text'));
  };
  return (
    <div className="cms-code" role="group" aria-label={t('cms.login.code')}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            boxes.current[i] = el;
          }}
          className={d ? 'full' : undefined}
          aria-label={t('cms.login.digit').replace('{n}', String(i + 1))}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'cms-login-error' : undefined}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={i === 0 && !quiet}
          value={d}
          onFocus={(e) => { e.target.select(); }}
          // The new digit is what was typed besides the old one; a phone's
          // autofill puts the whole code into the first box.
          onChange={(e) => { put(i, e.target.value.length === 2 ? e.target.value.replace(d, '') || d : e.target.value); }}
          onKeyDown={onKey(i)}
          onPaste={onPaste(i)}
        />
      ))}
    </div>
  );
}
