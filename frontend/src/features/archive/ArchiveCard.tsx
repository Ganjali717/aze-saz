import type { ArchiveItem } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDate } from '../../lib/format';
import { useLabels } from '../../lib/labels';
import { Icon } from '../../components/ui/Icon';
import { ScrollText } from '../../components/ui/icons';

// Tags: archive type · date · source status.
export function ArchiveCard({ item, tone }: { item: ArchiveItem; tone: ArtTone }) {
  const { t, lang } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <Card
      to={paths.archiveItem(item.slug)}
      glyph={<Icon of={ScrollText} />}
      tone={tone}
      tags={[taxonomy('archive_type', item.type), formatDate(item.date, lang) ?? t('meta.dateUnknown')]}
      status={item.sourceStatus}
      isSample={item.isSample}
      isDraft={item.isDraft}
      title={item.title}
      titleLevel="h4"
      text={item.description && <p>{item.description}</p>}
      action={t('card.enlarge')}
    />
  );
}
