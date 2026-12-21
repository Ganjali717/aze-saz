import type { Rights, SourceStatus } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';

const statusTone: Record<SourceStatus, string> = {
  confirmed: 'ok',
  checking: 'warn',
  oral: 'pom',
  disputed: 'pom',
};

export function StatusBadge({ status }: { status: SourceStatus }) {
  const { option } = useLabels();
  return (
    <span className={`badge ${statusTone[status]}`}>
      <span className="dot" aria-hidden="true" />
      {option('sourceStatuses', status)}
    </span>
  );
}

const rightsTone: Partial<Record<Rights, string>> = { open: 'ok', restricted: 'pom' };

export function RightsBadge({ rights }: { rights: Rights }) {
  const { option } = useLabels();
  return <span className={`badge ${rightsTone[rights] ?? 'warn'}`}>{option('rights', rights)}</span>;
}

// Marks demo records from the seed (isSample) so nobody takes them for facts.
export function SampleBadge() {
  const { t } = useI18n();
  return (
    <span className="badge sample" title={t('card.sampleHint')}>
      {t('card.sample')}
    </span>
  );
}

// Marks an unpublished record the preview of development and staging shows
// (imported research data under review). Production never returns one.
export function DraftBadge() {
  const { t } = useI18n();
  return (
    <span className="badge draft" title={t('card.draftHint')}>
      {t('card.draft')}
    </span>
  );
}

// «Nümunə» and «Yoxlanılır» marks of a record, in this order.
export function Marks({ of }: { of: { isSample: boolean; isDraft?: boolean } }) {
  return (
    <>
      {of.isSample && <SampleBadge />}
      {of.isDraft && <DraftBadge />}
    </>
  );
}
