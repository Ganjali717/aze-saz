import { brand } from '../../config/brand';
import { useSite } from '../../api/site';
import { pick, type TopbarDoc } from '../../features/nav/applyMenu';
import { useI18n } from '../../i18n/context';
import { NavTo } from './SubLink';

/** The bar above the header. The final design has none, so it is there only
 * when the editors gave it links (CMS «Üst zolaq»). */
export function Topbar() {
  const { lang } = useI18n();
  const site = useSite();
  const links = (site?.extra.topbar as TopbarDoc | undefined)?.links;
  if (!links?.length) return null;
  return (
    <div className="topbar">
      <div className="wrap topbar-in">
        <span className="topbar-name">{site?.general?.topline ?? brand.fullName}</span>
        <nav className="top-links" aria-label={brand.name}>
          {links.map((l) => (
            <NavTo key={l.to} to={l.to}>
              {pick(l.label, lang)}
            </NavTo>
          ))}
        </nav>
      </div>
    </div>
  );
}
