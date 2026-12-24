import type { Picture as Pic } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { Picture } from './Picture';
import type { ArtTone } from './tone';

/** The portrait of a person, or the medallion of the mockups in its place:
 * a buta with the first letter and «portret yoxdur». Never a stock face. */
export function Medallion({ image, letter, tone, sizes, eager, bare = false }: { image?: Pic; letter: string; tone: ArtTone; sizes: string; eager?: boolean; /** Whether there is a portrait is not known here. */ bare?: boolean }) {
  const { t } = useI18n();
  if (image && image.srcs.length > 0) return <Picture of={image} sizes={sizes} className="medallion" eager={eager} />;
  return (
    <span className={`medallion none art-${tone} strung`}>
      <span className="medallion-buta" aria-hidden="true">
        <i className="buta" />
        <b>{letter}</b>
      </span>
      {!bare && <small>{t('card.noPortrait')}</small>}
    </span>
  );
}
