import { useParams } from 'react-router-dom';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { useAshiq } from '../features/ashiqs/api';
import { AshiqProfile } from '../features/ashiqs/AshiqProfile';
import { isNotFound } from '../lib/apiErrors';
import '../features/catalog/catalog.css';

export function AshiqPage() {
  const { slug = '' } = useParams();
  const q = useAshiq(slug);
  if (q.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  return (
    <div className="page">
      <AshiqProfile ashiq={q.data} />
    </div>
  );
}
