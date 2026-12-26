import balabanUrl from '@assets/balaban.webp';
import { useI18n } from '../../i18n/context';
import { Anatomy } from '../instruments/Anatomy';
import { BALABAN_MARKS } from './parts';

/** «Balaban necə qurulub?» (Ganjali 25.12). */
export function BalabanAnatomy() {
  const { t } = useI18n();
  return (
    <Anatomy
      slug="balaban"
      eyebrow={t('balaban.eyebrow')}
      title={t('balaban.title')}
      text={t('balaban.text')}
      picture={<img src={balabanUrl} alt={t('balaban.alt')} width={160} height={640} loading="lazy" />}
      marks={BALABAN_MARKS}
      load={(m) => m.loadBalaban()}
      studio={(m, props) => <m.BalabanStudio {...props} />}
      model
    />
  );
}
