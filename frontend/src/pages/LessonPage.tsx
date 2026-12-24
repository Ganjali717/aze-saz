import { PagePicture } from '../components/ui/Picture';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { paths } from '../app/paths';
import { Marks, StatusBadge } from '../components/ui/Badges';
import { DetailState } from '../components/ui/DetailState';
import { PageHead } from '../components/ui/PageHead';
import { Part } from '../components/ui/Part';
import { Course } from '../features/lessons/Course';
import { useI18n } from '../i18n/context';
import { describe } from '../lib/head';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function LessonPage() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  const { slug = '' } = useParams();
  const q = useQuery(queries.lesson(slug));
  return (
    <DetailState query={q}>
      {(l) => (
        <article>
          <PageHead crumbs={[{ label: t('nav.lessons'), to: paths.lessons() }, { label: l.title }]} eyebrow={taxonomy('lesson_category', l.category)} title={l.title} head={{ description: describe(t('nav.lessons'), taxonomy('lesson_category', l.category), l.level) }}>
            <div className="phead-badges">
              <StatusBadge status={l.sourceStatus} />
              <Marks of={l} />
            </div>
            <p className="phead-lead">
              {t('lessons.level')}: {l.level ?? t('lessons.levelUnknown')}
            </p>
          </PageHead>
          <div className="wrap profile-body prof">
            <div className="prof-main">
              <PagePicture of={l.image} />
              <Part id="addimlar" title={t('lessons.steps')}>
                {l.steps.length === 0 ? (
                  <p className="muted">{t('profile.emptyTab')}</p>
                ) : (
                  <ol className="steps">
                    {l.steps.map((s, i) => (
                      <li key={`${String(i)}-${s}`}>{s}</li>
                    ))}
                  </ol>
                )}
              </Part>
            </div>
            <aside className="prof-side" aria-label={t('lessons.course')}>
              <Course now={l} />
            </aside>
          </div>
        </article>
      )}
    </DetailState>
  );
}
