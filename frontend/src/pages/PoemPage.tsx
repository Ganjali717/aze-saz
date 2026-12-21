import { useParams } from 'react-router-dom';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { usePoem } from '../features/poems/api';
import { PoemView } from '../features/poems/PoemView';
import { isNotFound } from '../lib/apiErrors';
import '../features/catalog/catalog.css';

export function PoemPage() {
  const { slug = '' } = useParams();
  const q = usePoem(slug);
  if (q.isPending) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  if (q.isError) return isNotFound(q.error) ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  return (
    <div className="page">
      <PoemView poem={q.data} />
    </div>
  );
}
