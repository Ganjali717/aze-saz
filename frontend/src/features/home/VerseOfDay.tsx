import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Verse } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, RefreshCw } from '../../components/ui/icons';

/** «Günün misrası»: the beginning of a poem, another one every day (the
 * server chooses); «Başqa misra» goes on. */
export function VerseOfDay({ verses, id = 'home-misra', title, start = 0 }: { verses: Verse[]; id?: string; title?: string; start?: number }) {
  const { t } = useI18n();
  const [n, setN] = useState(start);
  const v = verses[n % Math.max(1, verses.length)];
  if (!v) return null;
  return (
    <section className="blk line-day" aria-labelledby={id}>
      <div className="wrap">
        <h2 className="eyebrow" id={id}>{title || t('block.line')}</h2>
        <blockquote aria-live="polite">
          «{v.lines.map((l, i) => (
            <span key={i}>
              {i > 0 && <br />}
              {l}
            </span>
          ))}»
        </blockquote>
        <p>
          <Link className="link" to={paths.poem(v.slug)}>
            {v.author ? `${v.author.displayName} — ` : ''}
            {t('block.line.poem')}<Icon of={ArrowRight} size={16} side="after" />
          </Link>
          {verses.length > 1 && (
            <button type="button" className="link line-day-next" onClick={() => { setN(n + 1); }}>
              <Icon of={RefreshCw} size={16} side="before" />{t('block.line.next')}
            </button>
          )}
        </p>
      </div>
    </section>
  );
}
