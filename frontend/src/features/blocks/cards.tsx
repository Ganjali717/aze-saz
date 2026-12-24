import type { ReactNode } from 'react';
import type { ArchiveItem, AshiqCard as Ashiq, HavaCard as Hava, Instrument, Lesson, MediaCard as Media, News, Place, Poem, Publication } from '../../api/types';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import { toneAt, type ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { ArchiveCard } from '../archive/ArchiveCard';
import { AshiqCard } from '../ashiqs/AshiqCard';
import { HavaCard } from '../havas/HavaCard';
import { InstrumentCard } from '../instruments/InstrumentCard';
import { LessonCard } from '../lessons/LessonCard';
import { PublicationCard } from '../library/PublicationCard';
import { MediaCard } from '../media/MediaCard';
import { NewsCard } from '../news/NewsCard';
import { PoemCard } from '../poems/PoemCard';
import { Icon } from '../../components/ui/Icon';
import { MapPin } from '../../components/ui/icons';

function PlaceCard({ place, tone }: { place: Place; tone: ArtTone }) {
  const { t } = useI18n();
  return (
    <Card to={paths.place(place.slug)} glyph={<Icon of={MapPin} />} tone={tone} tags={[place.historicalName ?? '', place.modernName ?? '']} status={place.sourceStatus} isSample={place.isSample} isDraft={place.isDraft} title={place.name} titleLevel="h4" action={t('card.read')} />
  );
}

// The card of each kind, as its own list draws it. The server sends the data
// of the very same lists.
const CARDS: Record<string, (x: unknown, tone: ArtTone) => ReactNode> = {
  ashiq: (x, tone) => <AshiqCard ashiq={x as Ashiq} tone={tone} />,
  hava: (x, tone) => <HavaCard hava={x as Hava} tone={tone} />,
  poem: (x) => <PoemCard poem={x as Poem} />,
  publication: (x, tone) => <PublicationCard pub={x as Publication} tone={tone} />,
  media: (x, tone) => <MediaCard media={x as Media} tone={tone} />,
  archive: (x, tone) => <ArchiveCard item={x as ArchiveItem} tone={tone} />,
  lesson: (x, tone) => <LessonCard lesson={x as Lesson} tone={tone} />,
  news: (x) => <NewsCard news={x as News} tone="parch" />,
  instrument: (x, tone) => <InstrumentCard instrument={x as Instrument} tone={tone} />,
  place: (x, tone) => <PlaceCard place={x as Place} tone={tone} />,
};

export function Cards({ kind, items }: { kind: string; items: unknown[] }) {
  const draw = CARDS[kind];
  if (!draw) return null;
  return (
    <div className={`grid ${items.length % 4 === 0 ? 'g4' : 'g3'}`}>
      {items.map((x, i) => (
        <div key={(x as { id: string }).id} className="grid-cell">
          {draw(x, toneAt(i))}
        </div>
      ))}
    </div>
  );
}
