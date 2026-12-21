import { useParams } from 'react-router-dom';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { useHava } from '../features/havas/api';
import { HavaPassport } from '../features/havas/HavaPassport';
import { isNotFound } from '../lib/apiErrors';
import '../features/catalog/catalog.css';

export function HavaPage() {
  const { slug = '' } = useParams();
  const q = useHava(slug);
  if (q.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  return (
    <div className="page">
      <HavaPassport hava={q.data} />
    </div>
  );
}
