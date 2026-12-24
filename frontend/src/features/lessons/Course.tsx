import { Link } from 'react-router-dom';
import type { Lesson } from '../../api/types';
import { paths } from '../../app/paths';
import { SideCard } from '../../components/ui/Part';
import { useI18n } from '../../i18n/context';
import { useSubList } from '../catalog/api';

/** The lessons of the same category (mockup S16). What the reader has done
 * is not known to the site, so nothing is ticked. */
export function Course({ now }: { now: Lesson }) {
  const { t } = useI18n();
  const q = useSubList<Lesson>(`/lessons?category=${encodeURIComponent(now.category)}&limit=50`);
  const items = q.data?.items ?? [now];
  return (
    <SideCard title={t('lessons.course')}>
      <ol className="course">
        {items.map((l) => (
          <li key={l.id}>{l.id === now.id ? <b aria-current="page">{l.title}</b> : <Link to={paths.lesson(l.slug)}>{l.title}</Link>}</li>
        ))}
      </ol>
    </SideCard>
  );
}
