import { useI18n } from '../../i18n/context';
import { Studio, type StudioProps } from '../saz3d/Studio';
import { LAYOUTS, type Drawn } from './layouts';
import type { Angle } from './layouts/layout';

const ANGLES: Angle[] = ['front', 'side', 'back', 'top', 'reed', 'holes', 'sticks'];

/** An instrument in 3D: the studio of the saz without playing. */
export function InstrumentStudio({ slug, ...props }: StudioProps<string> & { slug: Drawn }) {
  const { t } = useI18n();
  const { setup, angles } = LAYOUTS[slug];
  return (
    <Studio
      {...props}
      setup={setup}
      label={t(`${slug}.model`)}
      names={{ studio: t(`${slug}.studio`), view: t(`${slug}.view`) }}
      views={ANGLES.flatMap((k) => { const at = angles[k]; return at ? [{ label: t(`instruments.view.${k}`), at }] : []; })}
    />
  );
}
