import { PoemList } from '../features/poems/PoemList';
import '../features/catalog/catalog.css';

export function PoemsPage() {
  return (
    <div className="page">
      <PoemList />
    </div>
  );
}
