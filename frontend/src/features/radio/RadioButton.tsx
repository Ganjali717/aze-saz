import { useI18n } from '../../i18n/context';
import { useRadio } from './context';

/** The pill of the header (mockup V2Home). */
export function RadioButton() {
  const { t } = useI18n();
  const radio = useRadio();
  if (!radio.available) return null;
  return (
    <button type="button" className="radio-pill" aria-pressed={radio.playing} onClick={radio.toggle}>
      <span aria-hidden="true">{radio.playing ? '❚❚' : <svg width="11" height="11" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="currentColor" /></svg>}</span>
      <b>{t('radio.title')}</b>
    </button>
  );
}
