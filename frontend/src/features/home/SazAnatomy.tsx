import sazUrl from '@assets/saz.webp';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import { Anatomy } from '../instruments/Anatomy';
import { HOTSPOTS } from '../saz3d/parts';

/** «Saz necə qurulub?», on the home page and on the page of the saz. */
export function SazAnatomy({ model = false }: { model?: boolean }) {
  const { t } = useI18n();
  return (
    <Anatomy
      slug="saz"
      eyebrow={t('home.saz.eyebrow')}
      title={t('home.saz.title')}
      text={t('home.saz.text')}
      picture={<img src={sazUrl} alt={t('home.sazAlt')} width={158} height={640} loading="lazy" />}
      marks={HOTSPOTS}
      load={(m) => m.loadSaz()}
      studio={(m, props) => <m.SazStudio {...props} />}
      model={model}
      action={
        <Link className="btn gold sm" to={paths.lessons({ category: 'sazin-esaslari' })}>
          {t('home.saz.lesson')}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
      }
    />
  );
}
