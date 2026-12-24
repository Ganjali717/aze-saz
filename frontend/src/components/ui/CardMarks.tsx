import type { SourceStatus } from '../../api/types';
import { Marks, StatusBadge } from './Badges';

/** What a reader must know before trusting a card: the source is not
 * confirmed, or the record is an example. A confirmed one has no marks. */
export function CardMarks({ of }: { of: { sourceStatus: SourceStatus; isSample: boolean; isDraft?: boolean } }) {
  if (of.sourceStatus === 'confirmed' && !of.isSample && !of.isDraft) return null;
  return (
    <span className="card-marks">
      {of.sourceStatus !== 'confirmed' && <StatusBadge status={of.sourceStatus} />}
      <Marks of={of} />
    </span>
  );
}
