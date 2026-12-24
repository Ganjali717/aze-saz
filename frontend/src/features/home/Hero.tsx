import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { HavaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { Emphasis } from '../../components/ui/Emphasis';
import { useI18n } from '../../i18n/context';
import { pick, type NavLinkDoc } from '../nav/applyMenu';

const icon = (d: ReactNode) => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    {d}
  </svg>
);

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
  const { t, lang } = useI18n();
  const n = (k: string) => counts?.[k] ?? 0;
  const parts = [['ashiqs', 'home.lead.ashiqs'], ['havas', 'home.lead.havas'], ['poems', 'home.lead.poems']] as const;
  const counted = parts.filter(([k]) => n(k) > 0).map(([k, key]) => `${String(n(k))} ${t(key)}`).join(', ');
  const doors = [
    { to: paths.havas(), name: t('home.door.listen'), text: t('home.door.listen.d'), icon: icon(<><path d="M3 14v-2a9 9 0 0118 0v2" /><rect x="3" y="14" width="4" height="7" rx="1.5" /><rect x="17" y="14" width="4" height="7" rx="1.5" /></>) },
    { to: paths.poems(), name: t('home.door.read'), text: t('home.door.read.d'), icon: icon(<><path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z" /><path d="M12 6v14" /></>) },
    { to: paths.lessons(), name: t('home.door.learn'), text: t('home.door.learn.d'), icon: icon(<><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c3 2 9 2 12 0v-5" /></>) },
  ];
  return (
    <section className="hero dots">
      <div className="wrap hero-in">
        <div>
          <h1>
            <Emphasis text={title || t('home.hero.title')} />
          </h1>
          <p className="lead">{lead || `${t('home.hero.lead')}${counted ? `: ${counted}` : ''}. ${t('home.hero.ask')}`}</p>
          {buttons.length > 0 ? (
            <div className="actions">
              {buttons.map((b, i) => (
                <Link key={b.to} className={i === 0 ? 'btn gold' : 'btn ghost'} to={b.to}>
                  {pick(b.label, lang)} →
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
          <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 5l11 7-11 7z" fill="currentColor" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
