import type { FormEvent } from 'react';
import type { MessageKey } from '../../i18n/az';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const isField = (x: EventTarget): x is Field => x instanceof HTMLInputElement || x instanceof HTMLTextAreaElement || x instanceof HTMLSelectElement;

/** The browser shows its own words at an empty field, in its own language.
 * These handlers of a form put ours there (QA #246). */
export const validityIn = (t: (k: MessageKey) => string) => ({
  onInvalidCapture: (e: FormEvent) => {
    const x = e.target;
    if (!isField(x)) return;
    x.setCustomValidity('');
    if (x.validity.valid) return;
    x.setCustomValidity(t(!x.validity.valueMissing ? 'form.invalid.email' : x.type === 'checkbox' ? 'form.invalid.check' : 'form.invalid.empty'));
  },
  onInputCapture: (e: FormEvent) => {
    if (isField(e.target)) e.target.setCustomValidity('');
  },
});
