import { useParams } from 'react-router-dom';
import { useSite } from '../api/site';
import { ErrorBlock } from '../components/ui/ErrorBlock';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { ApiError } from '../api/client';
import { usePageBlocks } from '../features/blocks/api';
import { Blocks } from '../features/blocks/Blocks';
import { pick } from '../features/nav/applyMenu';
import { useI18n } from '../i18n/context';
import { useHead } from '../lib/head';

/** A page the owner has made of blocks: /sehife/<slug>. */
export function BuilderPage() {
  const { slug = '' } = useParams();
  const { lang } = useI18n();
  const site = useSite();
  const q = usePageBlocks(`s/${slug}`, true);
  const title = q.data?.title ?? site?.pages?.[`s/${slug}`];
  useHead({ title: title ? pick(title, lang) : undefined, description: q.data?.description ? pick(q.data.description, lang) : undefined, noindex: q.isError });
  if (q.isError) return q.error instanceof ApiError && q.error.status === 404 ? <NotFoundBlock /> : <ErrorBlock onRetry={() => void q.refetch()} />;
  if (!q.data) return <div className="page profile-skeleton skeleton" aria-busy="true" />;
  const hasTitle = q.data.blocks.some((b) => b.type === 'hero');
  return (
    <>
      {!hasTitle && title && (
        <PageHead crumbs={[{ label: pick(title, lang) }]} eyebrow="" title={pick(title, lang)} />
      )}
      <Blocks page={q.data} own />
    </>
  );
}
