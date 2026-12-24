import { Link } from 'react-router-dom';
import logoUrl from '../../assets/brand/logo-mark.svg';
import { paths } from '../../app/paths';
import { useSite } from '../../api/site';
import { brand } from '../../config/brand';

// Logo mark A + name + tagline. The mark is decorative: the visible name is
// the accessible label, so the brand name lives only in brand.ts.
export function BrandLink({ onDark = false, onNavigate }: { onDark?: boolean; onNavigate?: () => void }) {
  return (
    <Link className={onDark ? 'brand brand--dark' : 'brand'} to={paths.home()} onClick={onNavigate}>
      <img className="brand-mark" src={logoUrl} alt="" width={40} height={40} />
      <span className="brand-text">
        <span className="brand-t">{brand.name}</span>
        <span className="brand-s">{useSite()?.general?.slogan ?? brand.tagline}</span>
      </span>
    </Link>
  );
}
