import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { queries } from '../api/queries';
import { aboutPages, paths, type AboutPage as AboutPageId } from '../app/paths';
import { StatusBadge } from '../components/ui/Badges';
import { NotFoundBlock } from '../components/ui/NotFoundBlock';
import { PageHead } from '../components/ui/PageHead';
import { SubNav } from '../components/ui/SubNav';
import { brand } from '../config/brand';
import { aboutPageSlug } from '../features/about/pages';
import { TextPage } from '../features/about/TextPage';
import { ContactForm } from '../features/forms/ContactForm';
import { SubmitMaterialForm } from '../features/forms/SubmitMaterialForm';
import type { MessageKey } from '../i18n/az';
import { useI18n } from '../i18n/context';
import '../features/catalog/catalog.css';

// The pages with a text of their own; «Material təqdim et» and «Əlaqə» are
// forms with their own heads (mockups S21, S22).
const texts = aboutPages.filter((p) => p !== 'teqdim' && p !== 'elaqe');

/** «Haqqında» (mockups S20–S22). */
export function AboutPage() {
  const { t } = useI18n();
  const { page } = useParams();
  const current = page as AboutPageId;
  if (!aboutPages.includes(current)) return <NotFoundBlock />;
  const slug = aboutPageSlug[current];
  if (current === 'teqdim' || current === 'elaqe') {
    const k = current === 'teqdim' ? 'submit' : 'contact';
    return (
      <div className="page">
        <PageHead crumbs={[{ label: t(`nav.about.${current}`) }]} eyebrow={t(`form.${k}.eyebrow`)} title={t(`form.${k}.title`)} head={{ description: t(`form.${k}.lead`) }}>
          <p className="phead-lead">{t(`form.${k}.lead`)}</p>
        </PageHead>
        <div className="wrap section-pad">{current === 'teqdim' ? <SubmitMaterialForm /> : <ContactForm />}</div>
      </div>
    );
  }
  const first = current === 'missiya';
  return (
    <div className="page">
      <PageHead crumbs={[{ label: t('nav.about'), to: paths.about('missiya') }, ...(first ? [] : [{ label: t(`nav.about.${current}`) }])]} eyebrow={t('about.title')} title={first ? brand.name : t(`nav.about.${current}`)}>
        <p className="phead-lead">
          {brand.name} {t('about.lead')}
        </p>
        {!first && <SubNav label={t('nav.about')} items={texts.map((p) => ({ to: paths.about(p), label: t(`nav.about.${p}`), current: p === current }))} />}
      </PageHead>
      <div className="wrap section-pad text-section">
        {first && <Cards />}
        <TextPage slug={slug} title={t(`nav.about.${current}`)} quietTitle={!first} />
        {current === 'redaksiya' && <SourcePolicy />}
        {first && <Numbers />}
      </div>
    </div>
  );
}

function Cards() {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.about')}>
      <ul className="about-cards">
        {texts.map((p) => (
          <li key={p}>
            <Link to={paths.about(p)} aria-current={p === 'missiya' ? 'page' : undefined}>
              <small>{t(`about.card.${p}` as MessageKey)}</small>
              <b>{t(`nav.about.${p}`)}</b>
              <span>{t(`about.cardText.${p}` as MessageKey)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const numbers = [
  ['ashiqs', 'home.lead.ashiqs'],
  ['havas', 'home.quick.havas'],
  ['poems', 'home.lead.poems'],
  ['publications', 'about.publications'],
] as const;

/** «Rəqəmlərlə»: what is published now, counted by the server. */
function Numbers() {
  const { t, word } = useI18n();
  const counts = useQuery(queries.home()).data?.counts;
  const known = numbers.filter(([k]) => (counts?.[k] ?? 0) > 0);
  if (known.length === 0) return null;
  return (
    <section aria-labelledby="about-numbers">
      <h2 id="about-numbers">{t('about.numbers')}</h2>
      <ul className="about-numbers">
        {known.map(([k, unit]) => (
          <li key={k}>
            <b>{counts?.[k]}</b> {word(counts?.[k] ?? 0, unit)}
          </li>
        ))}
      </ul>
    </section>
  );
}

// Source-status legend of the editorial page (prototype «Mənbə siyasəti»).
function SourcePolicy() {
  const { t } = useI18n();
  const rows = [
    ['confirmed', t('about.policy.confirmed')],
    ['checking', t('about.policy.checking')],
    ['oral', t('about.policy.oral')],
  ] as const;
  return (
    <section className="source-policy" aria-labelledby="source-policy">
      <h2 id="source-policy">{t('about.policy.title')}</h2>
      <ul className="rows">
        {rows.map(([status, text]) => (
          <li key={status}>
            <StatusBadge status={status} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
