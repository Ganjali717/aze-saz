import type { ComponentProps } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import type { MessageKey } from '../../i18n/az';
import { useI18n } from '../../i18n/context';
import { Icon } from '../../components/ui/Icon';
import { BookOpen, GraduationCap, Music, Play, ScrollText, Users } from '../../components/ui/icons';

const tiles: { icon: ComponentProps<typeof Icon>['of']; label: MessageKey; unit: MessageKey; count: string; to: string }[] = [
  { icon: Users, label: 'nav.ashiqs', unit: 'home.quick.profiles', count: 'ashiqs', to: paths.ashiqs() },
  { icon: Music, label: 'nav.havas', unit: 'home.quick.havas', count: 'havas', to: paths.havas() },
  { icon: BookOpen, label: 'library.title', unit: 'home.quick.records', count: 'publications', to: paths.library() },
  { icon: ScrollText, label: 'nav.poems', unit: 'home.quick.texts', count: 'poems', to: paths.poems() },
  { icon: Play, label: 'nav.archive.media', unit: 'home.quick.materials', count: 'media', to: paths.media() },
  { icon: GraduationCap, label: 'nav.lessons', unit: 'home.quick.lessons', count: 'lessons', to: paths.lessons() },
];

// «İrsin qatları»: one tile per section with the published count from /home.
export function QuickAccess({ counts }: { counts: Record<string, number> | undefined }) {
  const { t, tn } = useI18n();
  return (
    <section className="blk" aria-labelledby="home-quick">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">{t('home.quick.eyebrow')}</p>
            <h2 id="home-quick">{t('home.quick.title')}</h2>
          </div>
          <p>{t('home.quick.text')}</p>
        </div>
        <ul className="quick">
          {tiles.map((q) => (
            <li key={q.count}>
              <Link className="q" to={q.to}>
                <span className="q-ic" aria-hidden="true">
                  <Icon of={q.icon} size={24} />
                </span>
                <b>{t(q.label)}</b>
                <small>{!counts ? ' ' : q.count === 'poems' && !counts.poems ? t('home.quick.soon') : tn(counts[q.count] ?? 0, q.unit)}</small>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
