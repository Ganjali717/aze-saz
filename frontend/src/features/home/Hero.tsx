import sazUrl from "@assets/saz-940.webp";
import { Link } from "react-router-dom";
import type { HavaCard } from "../../api/types";
import { paths } from "../../app/paths";
import { Emphasis } from "../../components/ui/Emphasis";
import { useI18n } from "../../i18n/context";
import { pick, type NavLinkDoc } from "../nav/applyMenu";

// TZ v2 §2: hero texts; «Toxun və dinlə» stays. Until playback (M3.5) the
// saz leads to the hava of the week.
export function Hero({
  havaOfWeek,
  title,
  lead,
  buttons = [],
}: {
  havaOfWeek: HavaCard | null | undefined;
  /** Words of the page builder in place of the built-in ones; *part* is set
   * in italics. */
  title?: string;
  lead?: string;
  buttons?: NavLinkDoc[];
}) {
  const { t, lang } = useI18n();
  const sazTarget = havaOfWeek ? paths.hava(havaOfWeek.slug) : paths.havas();
  return (
    <section className="hero dots">
      <div className="wrap hero-in">
        <div>
          <p className="eyebrow eyebrow--gold">{t("home.hero.eyebrow")}</p>
          <h1>
            {title ? (
              <Emphasis text={title} />
            ) : (
              <>
                {t("home.hero.titleBefore")}
                <em>{t("home.hero.titleEm")}</em>
                {t("home.hero.titleAfter")}
              </>
            )}
          </h1>
          <p className="lead">{lead || t("home.hero.lead")}</p>
          <div className="actions">
            {buttons.length > 0 ? (
              buttons.map((b, i) => (
                <Link key={b.to} className={i === 0 ? "btn gold" : "btn ghost"} to={b.to}>
                  {pick(b.label, lang)} →
                </Link>
              ))
            ) : (
              <>
                <Link className="btn gold" to={paths.ashiqs()}>
                  {t("home.hero.explore")} →
                </Link>
                <Link className="btn ghost" to={paths.havas({ feature: "audio" })}>
                  ▶ {t("home.hero.listen")}
                </Link>
              </>
            )}
          </div>
        </div>
        {/* The rings and glow are larger than the saz on purpose; they sit
            beside the link so the tap target is the saz and its label only. */}
        <div className="hero-saz">
          <span className="ring r1" aria-hidden="true" />
          <span className="ring r2" aria-hidden="true" />
          <span className="ring r3" aria-hidden="true" />
          <span className="glow" aria-hidden="true" />
          <Link
            className="hero-saz-link"
            to={sazTarget}
            aria-label={`${t("home.hero.touch")}: ${t("home.hero.sazLink")}`}
          >
            {/* LCP element: fetch it ahead of the fonts. React 18 knows no
              fetchPriority prop, so the DOM attribute is passed through. */}
            <img
              className="saz"
              src={sazUrl}
              alt={t("home.sazAlt")}
              width={116}
              height={470}
              {...{ fetchpriority: "high" }}
            />
            <span className="hint" aria-hidden="true">
              ▶ {t("home.hero.touch")}
            </span>
          </Link>
        </div>
      </div>
    </section>
  );
}
