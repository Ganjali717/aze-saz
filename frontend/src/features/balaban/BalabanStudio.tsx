import { useI18n } from '../../i18n/context';
import { Studio, type StudioProps } from '../saz3d/Studio';
import { ANGLES, BALABAN, type BalabanPart } from './parts';

const KEYS = Object.keys(ANGLES) as (keyof typeof ANGLES)[];

/** The 3D balaban (Ganjali 25.12): the studio of the saz without playing. */
export function BalabanStudio(props: StudioProps<BalabanPart>) {
  const { t } = useI18n();
  return (
    <Studio
      {...props}
      setup={BALABAN}
      label={t('balaban.model')}
      names={{ studio: t('balaban.studio'), view: t('balaban.view') }}
      views={KEYS.map((k) => ({ label: t(`balaban.view.${k}`), at: ANGLES[k] }))}
    />
  );
}
