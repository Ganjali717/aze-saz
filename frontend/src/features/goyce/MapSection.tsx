import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { GoyceMap } from './GoyceMap';
import { useHasMap } from './onMap';

/** Words on the left, the map on the right (mockup V2Home). */
export function MapSection({ id, eyebrow, title, text }: { id: string; eyebrow?: string; title?: string; text?: string }) {
  const { t } = useI18n();
  const places = useQuery(queries.places());
  const villages = (places.data?.items ?? []).filter((p) => p.level === 'kend').length;
  if (!useHasMap()) return null;
  return (
    <section className="blk" aria-labelledby={id}>
      <div className="wrap map-split">
        <div>
          <p className="eyebrow">{eyebrow || t('home.map.eyebrow')}</p>
          <h2 id={id}>{title || t('home.map.title')}</h2>
          <p>{text || t('home.map.text')}</p>
          <Link className="btn night" to={paths.goyceSection('xerite')}>
            {villages > 0 ? t('home.map.all').replace('{n}', String(villages)) : t('nav.goyce.xerite')}
          </Link>
        </div>
        <GoyceMap />
      </div>
    </section>
  );
}
