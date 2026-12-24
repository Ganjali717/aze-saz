import { Link } from 'react-router-dom';
import type { HavaCard } from '../../api/types';
import { firstHeroLead } from '../../app/firstPaint';
import { paths } from '../../app/paths';
import { Emphasis } from '../../components/ui/Emphasis';
import { useI18n } from '../../i18n/context';
import { pick, type NavLinkDoc } from '../nav/applyMenu';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, BookOpen, GraduationCap, Headphones, Play } from '../../components/ui/icons';

// The top of the home page (mockup V2Home): the question, three doors, and
// the disc with the hava of the week.
export function Hero({
  hava,
  counts,
  title,
  lead,
  buttons = [],
}: {
  hava: HavaCard | null | undefined;
  counts: Record<string, number> | undefined;
  /** Words of the page builder in place of the built-in ones; *part* is set
   * in italics. */
  title?: string;
  lead?: string;
  buttons?: NavLinkDoc[];
}) {
  const { t, tn, lang } = useI18n();
  const n = (k: string) => counts?.[k] ?? 0;
  const parts = [['ashiqs', 'home.lead.ashiqs'], ['havas', 'home.lead.havas'], ['poems', 'home.lead.poems']] as const;
  const counted = parts.filter(([k]) => n(k) > 0).map(([k, key]) => tn(n(k), key)).join(', ');
  // Until the counts have come, the line of the server that has them already.
  const known = !counts && lang === 'az' ? firstHeroLead() : '';
  const doors = [
    { to: paths.havas(), name: t('home.door.listen'), text: t('home.door.listen.d'), icon: <Icon of={Headphones} size={24} /> },
    { to: paths.poems(), name: t('home.door.read'), text: t('home.door.read.d'), icon: <Icon of={BookOpen} size={24} /> },
    { to: paths.lessons(), name: t('home.door.learn'), text: t('home.door.learn.d'), icon: <Icon of={GraduationCap} size={24} /> },
  ];
  return (
    <section className="hero strung">
      <div className="wrap hero-in">
        <div>
          <h1>
            <Emphasis text={title || t('home.hero.title')} />
          </h1>
          <p className="lead">{lead || known || `${t('home.hero.lead')}${counted ? `: ${counted}` : ''}. ${t('home.hero.ask')}`}</p>
          {buttons.length > 0 ? (
            <div className="actions">
              {buttons.map((b, i) => (
                <Link key={b.to} className={i === 0 ? 'btn gold' : 'btn ghost'} to={b.to}>
                  {pick(b.label, lang)}<Icon of={ArrowRight} size={16} side="after" />
                </Link>
              ))}
            </div>
          ) : (
            <ul className="doors">
              {doors.map((d) => (
                <li key={d.to}>
                  <Link to={d.to}>
                    {d.icon}
                    <span>
                      <b>{d.name}</b>
                      <small>{d.text}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Disc hava={hava} />
      </div>
    </section>
  );
}

/** The turning rings with six butas and the hava in the middle. */
function Disc({ hava }: { hava: HavaCard | null | undefined }) {
  const { t } = useI18n();
  const who = hava?.ashiqs[0]?.displayName;
  return (
    <div className="disc">
      <div className="disc-rings" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ transform: `rotate(${String(i * 60)}deg)` }}><i className="buta" /></span>)}
      </div>
      <div className="disc-in">
        <p className="disc-eyebrow">{t(hava ? 'home.disc.now' : 'home.havas.eyebrow')}</p>
        <p className="disc-name">{hava?.name ?? t('nav.havas')}</p>
        {who && <p className="disc-who">{who}</p>}
        <Link to={hava ? paths.hava(hava.slug) : paths.havas()} aria-label={hava ? `${t('home.disc.play')}: ${hava.name}` : t('home.havas.all')}>
          <Icon of={Play} solid />
        </Link>
      </div>
    </div>
  );
}
