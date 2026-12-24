import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';

/** One of several, as pills: radio buttons, so the keyboard works as usual. */
export function Choice({ name, legend, options }: { name: string; legend: string; options: readonly MessageKey[] }) {
  const { t } = useI18n();
  return (
    <fieldset className="choice">
      <legend className="sr-only">{legend}</legend>
      {options.map((k, i) => (
        <label key={k}>
          <input type="radio" name={name} value={t(k)} defaultChecked={i === 0} />
          <span>{t(k)}</span>
        </label>
      ))}
    </fieldset>
  );
}

// People never see or fill this field; bots that fill every input do.
export function Honeypot() {
  return (
    <div className="hp" aria-hidden="true">
      <label>
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
    </div>
  );
}

export function FormError({ text }: { text: string }) {
  return text ? (
    <p className="pform-error" role="alert">
      {text}
    </p>
  ) : null;
}
