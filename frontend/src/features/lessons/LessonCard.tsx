import type { Lesson } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';
import { Icon } from '../../components/ui/Icon';
import { GraduationCap } from '../../components/ui/icons';

// Tags: category · level · source status.
export function LessonCard({ lesson, tone }: { lesson: Lesson; tone: ArtTone }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <Card
      to={paths.lesson(lesson.slug)}
      glyph={<Icon of={GraduationCap} />}
      tone={tone}
      tags={[taxonomy('lesson_category', lesson.category), lesson.level ?? t('lessons.levelUnknown')]}
      status={lesson.sourceStatus}
      isSample={lesson.isSample}
      isDraft={lesson.isDraft}
      title={lesson.title}
      titleLevel="h4"
      text={<p>{t('lessons.steps', )}: {lesson.steps.length}</p>}
      action={t('card.start')}
    />
  );
}
