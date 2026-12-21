import type { Lesson } from '../api/types';
import { PageHead } from '../components/ui/PageHead';
import { toneAt } from '../components/ui/tone';
import { SimpleCatalog } from '../features/catalog/SimpleCatalog';
import { LessonCard } from '../features/lessons/LessonCard';
import { useI18n } from '../i18n/context';
import { useLabels } from '../lib/labels';
import '../features/catalog/catalog.css';

export function LessonsPage() {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('lessons.title') }]} eyebrow={t('lessons.eyebrow')} title={t('lessons.title')} head={{ description: t('lessons.lead') }}>
        <p className="phead-lead">{t('lessons.lead')}</p>
      </PageHead>
      <SimpleCatalog<Lesson>
        path="/lessons"
        searchPlaceholder={t('lessons.searchPlaceholder')}
        facets={[{ key: 'category', title: t('lessons.category'), label: (v) => taxonomy('lesson_category', v) }]}
        render={(items) => (
          <div className="grid g3">
            {items.map((l, i) => (
              <LessonCard key={l.id} lesson={l} tone={toneAt(i)} />
            ))}
          </div>
        )}
      />
    </div>
  );
}
