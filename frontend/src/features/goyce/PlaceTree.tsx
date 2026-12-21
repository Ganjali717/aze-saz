import { Link } from 'react-router-dom';
import type { Place } from '../../api/types';
import { buildPlaceTree, type PlaceNode as Node } from './placeTree';
import { paths } from '../../app/paths';
import { SampleBadge } from '../../components/ui/Badges';
import { useLabels } from '../../lib/labels';

function Branch({ node }: { node: Node }) {
  const { option } = useLabels();
  return (
    <li>
      <div className="tree-node">
        <Link to={paths.place(node.place.slug)}>{node.place.name}</Link>
        <span className="muted small">
          {option('placeLevels', node.place.level)} {node.place.isSample && <SampleBadge />}
        </span>
      </div>
      {node.children.length > 0 && (
        <ul>
          {node.children.map((c) => (
            <Branch key={c.place.id} node={c} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function PlaceTree({ places, label }: { places: Place[]; label: string }) {
  return (
    <ul className="tree" aria-label={label}>
      {buildPlaceTree(places).map((n) => (
        <Branch key={n.place.id} node={n} />
      ))}
    </ul>
  );
}
