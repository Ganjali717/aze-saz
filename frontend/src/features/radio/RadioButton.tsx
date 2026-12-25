import { useI18n } from '../../i18n/context';
import { useRadio } from './context';
import { Icon } from '../../components/ui/Icon';
import { Pause, Play } from '../../components/ui/icons';

/** The pill of the header (mockup V2Home). */
export function RadioButton() {
  const { t } = useI18n();
  const radio = useRadio();
  if (!radio.available) return null;
  return (
    <button type="button" className="radio-pill" title={t('radio.title')} aria-pressed={radio.playing} onClick={radio.toggle}>
      <span><Icon of={radio.playing ? Pause : Play} size={16} solid /></span>
      <b>{t('radio.title')}</b>
    </button>
  );
}
