import { Link } from 'react-router-dom';
import type { Lineage } from '../../api/types';
import { paths } from '../../app/paths';
import { StatusBadge } from '../../components/ui/Badges';
import { useI18n } from '../../i18n/context';
import { buildTrees, type LineageNode as Node } from './lineage';

function Branch({ node }: { node: Node }) {
  return (
    <li>
      <div className="tree-node">
        <Link to={paths.ashiq(node.ashiq.slug)}>
          <span className="mini-glyph" aria-hidden="true">
            {node.ashiq.glyph}
          </span>
          {node.ashiq.displayName}
        </Link>
        {node.status && <StatusBadge status={node.status} />}
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((c) => (
            <Branch key={c.ashiq.slug} node={c} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function LineageTree({ data }: { data: Lineage }) {
  const { t } = useI18n();
  const trees = buildTrees(data);
  if (trees.length === 0) return <p className="muted">{t('lineage.empty')}</p>;
  return (
    <ul className="tree" aria-label={t('nav.ashiqs.lineage')}>
      {trees.map((n) => (
        <Branch key={n.ashiq.slug} node={n} />
      ))}
    </ul>
  );
}
